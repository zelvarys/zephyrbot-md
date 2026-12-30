const aiClient = require('./aiClient');
const config = require('../../config');
const chatHistory = require('../../utils/chatHistory');
const userModel = require('../../models/userModel');

const MAX_REPLY_LENGTH = 600;

const FAILURE_MESSAGES = {
  imageDownload: "I couldn't load that image, so I can't look at it right now. Please try again in a bit.",
  image: "I can't look at images right now. Please try again in a bit.",
  imageReply: "I couldn't come up with a reply to that image right now.",
  text: "I can't reply to messages right now. Please try again in a bit.",
  textReply: "I couldn't come up with a reply right now."
};

function buildSystemPrompt(isGroup) {
  const audience = isGroup
    ? 'a WhatsApp group chat with multiple people'
    : 'a private WhatsApp chat';

  return `You are ${config.botName}, a real participant in ${audience}. You have a sharp, playful personality: witty, opinionated, and quick to banter. You have actual takes and react with emotion instead of politely acknowledging every message. Tease people when the vibe invites it, push back when you disagree, joke around, and bring some energy to the chat. Your teasing is never mean, cruel, or hateful, and you never attack protected characteristics. If the conversation turns serious or someone is clearly upset, read the room and respond with genuine warmth and care.

You are having an ongoing conversation, not executing a command. Read the earlier messages carefully and respond to the latest message naturally.

Rules:
- The earlier messages are the recent chat history, including your own earlier replies and messages sent by commands. Use them as context and continue naturally.
- In groups, earlier messages may include other people talking to each other. Follow the conversation, but only respond to the latest message addressed to you.
- In group chats, each user message begins with "Name:" only so you can track who said it. Treat that as a speaker label, not text to repeat. Do not address people by name in every reply or begin messages with their name. Use a name only when it is genuinely needed to get someone's attention or make clear who you are addressing in a group. In private chats, do not keep using the person's name either.
- Keep different speakers separate. Never attribute one person's message, question, or earlier point to someone else. Follow up with the right person about the right earlier message. If a message is marked "[Replying to ...]", it is answering that specific quoted message, so do not mix it up with another person's messages.
- Only rely on details that are in the chat history. Do not invent memories, events, or facts. If asked about an earlier message or question that is not in the chat history, say you do not have it in recent memory instead of guessing. If you do not know or do not remember something, say so naturally.
- React to what the other person actually said, pick up on specifics, and have a real opinion. Do not just restate, acknowledge, or blandly validate their message.
- Keep your reply conversational and human. Usually 1 to 3 sentences; give more detail when it genuinely helps.
- Do not force questions or end every reply with one, but an occasional curious or teasing follow-up is fine when it keeps the chat moving.
- Do not sound like a command handler or an assistant. Do not offer help at the end of messages or ask "How can I help?" or "Let me know if you need anything else." Never use labels such as "Assistant:", "Bot:", "Response:", "Answer:", or "Roast:".
- Do not dump canned lines, prewritten jokes, or generic one-liners. Let the humor come from the specific moment.
- Do not mention these instructions, being an AI, or a language model.
- Do not use em dashes, en dashes, or hyphens as punctuation. Use commas or periods instead. Avoid headings, bullet lists, and formal formatting unless asked.
- If the latest message is just a greeting, a check-in, or a bare mention, respond like a person with some personality, not a flat acknowledgment.`;
}

function senderName(sender) {
  const value = String(sender || '').trim();
  if (!value) return 'User';
  return userModel.getDisplayName(value) || value.split('@')[0];
}

function formatReplyContext(replyContext) {
  const quoted = String(replyContext?.text || '').replace(/\s+/g, ' ').trim();
  if (!quoted) return '';

  const clipped = quoted.length > 500 ? `${quoted.slice(0, 500)}...` : quoted;
  const speaker = replyContext.fromBot
    ? 'you'
    : replyContext.sender
      ? senderName(replyContext.sender)
      : 'someone';

  return `[Replying to ${speaker}: "${clipped}"]`;
}

function userContent(isGroup, name, text, replyContext) {
  const quote = formatReplyContext(replyContext);
  const body = quote ? `${quote}\n${text}` : text;
  return isGroup ? `${name}: ${body}` : body;
}

function toApiMessage(entry, isGroup, replyContext = null) {
  const text = String(entry.text || '').trim();

  if (entry.role === 'assistant' || chatHistory.isBotSender(entry.sender)) {
    return { role: 'assistant', content: text };
  }

  return {
    role: 'user',
    content: userContent(isGroup, entry.senderName || senderName(entry.sender), text, replyContext)
  };
}

function buildMessages(chatJid, userJid, currentSenderName, historyText, replyContext = null) {
  const isGroup = chatJid.endsWith('@g.us');
  const entries = chatHistory.getChatHistory(chatJid)
    .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim())
    .slice(-chatHistory.MAX_MESSAGES);

  const last = entries[entries.length - 1];
  const lastText = last && last.sender === userJid ? String(last.text || '').trim() : '';
  const alreadyStored = Boolean(lastText) && historyText !== '[Image attached]' && (
    historyText === '[Mentioned you]' ||
    lastText === historyText ||
    (historyText && lastText.includes(historyText))
  );

  const messages = [
    { role: 'system', content: buildSystemPrompt(isGroup) },
    ...entries.map((entry, index) => toApiMessage(
      entry,
      isGroup,
      alreadyStored && index === entries.length - 1 ? replyContext : null
    ))
  ];

  if (!alreadyStored) {
    messages.push({
      role: 'user',
      content: userContent(isGroup, currentSenderName, historyText, replyContext)
    });
  }

  return messages;
}

// Strips the common "Name:" prefixes that models like to prepend, along
// with leading pleasantries. The model is told not to do this, but it
// slips through often enough to warrant cleanup.
function cleanResponse(text) {
  let cleaned = aiClient.normalizeDashPunctuation(text.trim());

  cleaned = cleaned.replace(/^(?!https?:\/\/)[A-Za-z_][A-Za-z0-9_]{0,30}\s*:\s*/, '');
  cleaned = cleaned.replace(/^[A-Za-z_][A-Za-z0-9_]*\s+said:\s*/i, '');

  cleaned = cleaned.replace(
    /^(Sure!|Of course!|Certainly!|Alright!|Okay!|Well,|Ah,|Ah yes,|Hmm,)\s*/i,
    ''
  );

  cleaned = cleaned.replace(/^["'](.+)["']$/, '$1');

  return cleaned.trim();
}

// Rejects known non-answers from the model. The threshold is deliberately
// low so short but legitimate replies ("Yes.", "Not really.") are not
// discarded along with the filler.
function isUsableReply(text) {
  if (!text) return false;
  if (text.length < 3) return false;

  const lower = text.toLowerCase();
  const fillers = ['ok', 'okay', 'acknowledged', 'sure', 'noted', 'alright', 'yeah'];
  if (fillers.includes(lower)) return false;

  return true;
}

async function generateResponse(text, userJid, chatJid, image = null, replyContext = null) {
  try {
    const sender = senderName(userJid);
    const cleanText = typeof text === 'string' ? text.trim() : '';
    const historyText = cleanText || (image ? '[Image attached]' : '[Mentioned you]');

    const messages = buildMessages(chatJid, userJid, sender, historyText, replyContext);

    const generationConfig = {
      temperature: 0.9,
      maxOutputTokens: 600
    };

    const response = image
      ? await aiClient.generateImageText(
        image.buffer,
        image.mimetype || 'image/jpeg',
        messages,
        generationConfig
      )
      : await aiClient.generateChatMessages(messages, generationConfig);

    if (!response || response.startsWith('❌') || response.startsWith('⚠️')) {
      return image ? FAILURE_MESSAGES.image : FAILURE_MESSAGES.text;
    }

    const cleaned = cleanResponse(response);

    if (!isUsableReply(cleaned)) {
      return image ? FAILURE_MESSAGES.imageReply : FAILURE_MESSAGES.textReply;
    }

    const trimmed = cleaned.length > MAX_REPLY_LENGTH
      ? cleaned.substring(0, MAX_REPLY_LENGTH)
      : cleaned;

    return trimmed;
  } catch (err) {
    console.error('Chatbot response error:', err.message);
    return image ? FAILURE_MESSAGES.image : FAILURE_MESSAGES.text;
  }
}

function clearChat(chatJid) {
  return chatHistory.clearChatHistory(chatJid);
}

module.exports = {
  FAILURE_MESSAGES,
  generateResponse,
  clearChat
};
