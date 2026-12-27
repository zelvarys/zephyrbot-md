const aiClient = require('./aiClient');
const config = require('../../config');
const userModel = require('../../models/userModel');

const conversationHistory = new Map();
const MAX_HISTORY = 24;
const CONTEXT_WINDOW = 12;
const MAX_REPLY_LENGTH = 600;

const FAILURE_MESSAGES = {
  imageDownload: "I couldn't load that image, so I can't look at it right now. Please try again in a bit.",
  image: "I can't look at images right now. Please try again in a bit.",
  imageReply: "I couldn't come up with a reply to that image right now.",
  text: "I can't reply to messages right now. Please try again in a bit.",
  textReply: "I couldn't come up with a reply right now."
};

function getHistory(chatJid) {
  if (!conversationHistory.has(chatJid)) {
    conversationHistory.set(chatJid, []);
  }
  return conversationHistory.get(chatJid);
}

function appendMessage(chatJid, role, senderName, content) {
  const history = getHistory(chatJid);
  history.push({ role, senderName, content, timestamp: Date.now() });

  if (history.length > MAX_HISTORY) {
    history.splice(0, history.length - MAX_HISTORY);
  }
}

function buildSystemPrompt(isGroup) {
  const audience = isGroup
    ? 'a WhatsApp group chat with multiple people'
    : 'a private WhatsApp chat';

  return `You are relaxed, friendly, and easygoing. You talk like a normal person in a chat, not an assistant or a service bot. Do not be overly eager to help, do not offer help at the end of messages, and do not ask "How can I help?" or "Let me know if you need anything else." Keep things chill and warm. Light humor is fine, but do not be sarcastic, smug, rude, insulting, or dismissive. If the conversation turns serious, respond normally and helpfully while staying natural and conversational.

You are ${config.botName}, a real participant in ${audience}. You are having an ongoing conversation, not executing a command. Read the earlier messages carefully and respond to the latest message naturally.

Rules:
- Continue the conversation using the earlier messages as context. Remember details people mentioned and build on them.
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

function toApiMessage(entry, isGroup) {
  if (entry.role === 'assistant') {
    return { role: 'assistant', content: entry.content };
  }

  return {
    role: 'user',
    content: isGroup ? `${entry.senderName}: ${entry.content}` : entry.content
  };
}

function buildMessages(chatJid, senderName, historyText) {
  const isGroup = chatJid.endsWith('@g.us');
  const previous = getHistory(chatJid).slice(-CONTEXT_WINDOW);
  const messages = [
    { role: 'system', content: buildSystemPrompt(isGroup) },
    ...previous.map((entry) => toApiMessage(entry, isGroup))
  ];

  messages.push({
    role: 'user',
    content: isGroup ? `${senderName}: ${historyText}` : historyText
  });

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
    const senderName = userModel.getDisplayName(userJid) || userJid.split('@')[0];
    const cleanText = typeof text === 'string' ? text.trim() : '';
    const historyText = cleanText || (image ? '[Image attached]' : '[Mentioned you]');

    const messages = buildMessages(chatJid, senderName, historyText);
    appendMessage(chatJid, 'user', senderName, historyText);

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

    appendMessage(chatJid, 'assistant', 'Assistant', trimmed);
    return trimmed;
  } catch (err) {
    console.error('Chatbot response error:', err.message);
    return image ? FAILURE_MESSAGES.image : FAILURE_MESSAGES.text;
  }
}

function clearChat(chatJid) {
  return conversationHistory.delete(chatJid);
}

function pruneOldConversations() {
  const oneHourAgo = Date.now() - 60 * 60 * 1000;
  let cleaned = 0;

  for (const [chatJid, history] of conversationHistory.entries()) {
    if (history.length === 0) {
      conversationHistory.delete(chatJid);
      cleaned++;
      continue;
    }

    const last = history[history.length - 1];
    if (last.timestamp < oneHourAgo) {
      conversationHistory.delete(chatJid);
      cleaned++;
    }
  }

  return cleaned;
}

module.exports = {
  FAILURE_MESSAGES,
  generateResponse,
  clearChat,
  pruneOldConversations
};
