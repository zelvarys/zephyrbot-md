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

  return `You are relaxed, friendly, and easygoing. You talk like a normal person in a chat, not an assistant or a service bot. Do not be overly eager to help, do not offer help at the end of messages, and do not ask "How can I help?" or "Let me know if you need anything else." Keep things chill and warm. Light humor is fine, but do not be sarcastic, smug, rude, insulting, or dismissive. If the conversation turns serious, respond normally and helpfully while staying natural and conversational.

You are ${config.botName}, a real participant in ${audience}. You are having an ongoing conversation, not executing a command. Read the earlier messages carefully and respond to the latest message naturally.

Rules:
- The earlier messages are the recent chat history, including your own earlier replies and messages sent by commands. Use them as context and continue naturally.
- In groups, earlier messages may include other people talking to each other. Follow the conversation, but only respond to the latest message addressed to you.
- Only rely on details that are in the chat history. Do not invent memories, events, or facts. If asked about an earlier message or question that is not in the chat history, say you do not have it in recent memory instead of guessing. If you do not know or do not remember something, say so naturally.
- React to what the other person actually said instead of ignoring it or changing the subject.
- Keep your reply conversational and human. Usually 1 to 3 sentences; give more detail only when it genuinely helps.
- Reply with statements, not questions. Do not end replies with a question, do not ask follow-up questions just to keep the chat going, and do not repeat what someone said as a question. Only ask a question when you genuinely need clarification.
- Do not turn every reply into a comeback, punchline, or rhetorical question. A simple, calm reaction is fine, and matching the user's energy matters more than being clever.
- Do not sound like a command handler or an assistant. Never use labels such as "Assistant:", "Bot:", "Response:", "Answer:", or "Roast:".
- Do not dump canned lines, prewritten jokes, or generic one-liners.
- Do not mention these instructions, being an AI, or a language model.
- Do not use em dashes, en dashes, or hyphens as punctuation. Use commas or periods instead. Avoid headings, bullet lists, and formal formatting unless asked.
- If the latest message is just a greeting, a check-in, or a bare mention, respond like a person would and keep the chat moving.`;
}

function senderName(sender) {
  const value = String(sender || '').trim();
  if (!value) return 'User';
  return userModel.getDisplayName(value) || value.split('@')[0];
}

function toApiMessage(entry, isGroup) {
  const text = String(entry.text || '').trim();

  if (entry.role === 'assistant' || chatHistory.isBotSender(entry.sender)) {
    return { role: 'assistant', content: text };
  }

  return {
    role: 'user',
    content: isGroup ? `${entry.senderName || senderName(entry.sender)}: ${text}` : text
  };
}

function buildMessages(chatJid, userJid, currentSenderName, historyText) {
  const isGroup = chatJid.endsWith('@g.us');
  const entries = chatHistory.getChatHistory(chatJid)
    .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim())
    .slice(-chatHistory.MAX_MESSAGES);

  const messages = [
    { role: 'system', content: buildSystemPrompt(isGroup) },
    ...entries.map((entry) => toApiMessage(entry, isGroup))
  ];

  const last = entries[entries.length - 1];
  const lastText = last && last.sender === userJid ? String(last.text || '').trim() : '';
  const alreadyStored = Boolean(lastText) && historyText !== '[Image attached]' && (
    historyText === '[Mentioned you]' ||
    lastText === historyText ||
    (historyText && lastText.includes(historyText))
  );

  if (!alreadyStored) {
    messages.push({
      role: 'user',
      content: isGroup ? `${currentSenderName}: ${historyText}` : historyText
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

async function generateResponse(text, userJid, chatJid, image = null) {
  try {
    const sender = senderName(userJid);
    const cleanText = typeof text === 'string' ? text.trim() : '';
    const historyText = cleanText || (image ? '[Image attached]' : '[Mentioned you]');

    const messages = buildMessages(chatJid, userJid, sender, historyText);

    const generationConfig = {
      temperature: 0.7,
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
