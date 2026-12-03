// Shared helpers for reading text and context from a Baileys message.

function extractText(message: any): string {
  if (!message) return '';

  if (message.conversation) return message.conversation;
  if (message.extendedTextMessage?.text) return message.extendedTextMessage.text;
  if (message.imageMessage?.caption) return message.imageMessage.caption;
  if (message.videoMessage?.caption) return message.videoMessage.caption;
  if (message.documentMessage?.caption) return message.documentMessage.caption;

  return '';
}

function getQuotedMessage(msg: any): any {
  return msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;
}

function getQuotedText(msg: any): string {
  return extractText(getQuotedMessage(msg));
}

function getQuotedStanzaId(msg: any): string | null {
  return msg?.message?.extendedTextMessage?.contextInfo?.stanzaId || null;
}

function getMentionedJids(msg: any): string[] {
  const mentioned = msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid;
  return Array.isArray(mentioned) ? mentioned : [];
}

function getFirstMentioned(msg: any): string | null {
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

export {};
