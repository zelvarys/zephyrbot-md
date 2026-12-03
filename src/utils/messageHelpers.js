// Shared helpers for reading text and context from a Baileys message.

function extractText(message) {
  if (!message) return '';

  if (message.conversation) return message.conversation;
  if (message.extendedTextMessage?.text) return message.extendedTextMessage.text;
  if (message.imageMessage?.caption) return message.imageMessage.caption;
  if (message.videoMessage?.caption) return message.videoMessage.caption;
  if (message.documentMessage?.caption) return message.documentMessage.caption;

  return '';
}

function getQuotedMessage(msg) {
  return msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;
}

function getQuotedText(msg) {
  return extractText(getQuotedMessage(msg));
}

function getQuotedStanzaId(msg) {
  return msg?.message?.extendedTextMessage?.contextInfo?.stanzaId || null;
}

function getMentionedJids(msg) {
  const mentioned = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid;
  return Array.isArray(mentioned) ? mentioned : [];
}

function getFirstMentioned(msg) {
  return getMentionedJids(msg)[0] || null;
}

module.exports = {
  extractText,
  getQuotedMessage,
  getQuotedText,
  getQuotedStanzaId,
  getMentionedJids,
  getFirstMentioned
};
