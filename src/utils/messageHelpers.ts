// Shared helpers for reading text and context from a Baileys message.

function unwrapMessage(message: any): any {
  let current = message;

  for (let depth = 0; depth < 4 && current; depth++) {
    const nested =
      current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessageV2Extension?.message ||
      current.ephemeralMessage?.message ||
      current.documentWithCaptionMessage?.message;

    if (!nested) break;
    current = nested;
  }

  return current;
}

function extractText(message: any): string {
  message = unwrapMessage(message);
  if (!message) return '';

  if (message.conversation) return message.conversation;
  if (message.extendedTextMessage?.text) return message.extendedTextMessage.text;
  if (message.imageMessage?.caption) return message.imageMessage.caption;
  if (message.videoMessage?.caption) return message.videoMessage.caption;
  if (message.documentMessage?.caption) return message.documentMessage.caption;

  return '';
}

function getRawQuotedMessage(msg: any): any {
  return msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage || null;
}

function getQuotedMessage(msg: any): any {
  return unwrapMessage(getRawQuotedMessage(msg));
}

function isViewOnceMessage(message: any): boolean {
  let current = message;

  for (let depth = 0; depth < 4 && current; depth++) {
    if (
      current.viewOnceMessage ||
      current.viewOnceMessageV2 ||
      current.viewOnceMessageV2Extension ||
      current.imageMessage?.viewOnce ||
      current.videoMessage?.viewOnce ||
      current.audioMessage?.viewOnce ||
      current.extendedTextMessage?.viewOnce ||
      current.documentMessage?.viewOnce
    ) {
      return true;
    }

    current =
      current.ephemeralMessage?.message ||
      current.documentWithCaptionMessage?.message ||
      null;
  }

  return false;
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
  unwrapMessage,
  extractText,
  getRawQuotedMessage,
  getQuotedMessage,
  getQuotedText,
  getQuotedStanzaId,
  isViewOnceMessage,
  getMentionedJids,
  getFirstMentioned
};

export {};
