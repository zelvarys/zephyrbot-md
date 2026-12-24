const { getMessageContextInfo } = require('./messageHelpers');

function getContextInfo(msg: any): any {
  return getMessageContextInfo(msg);
}

function getTargetJid(msg: any, fallback: string): string {
  const contextInfo = getContextInfo(msg);
  return contextInfo?.mentionedJid?.[0] || contextInfo?.participant || fallback;
}

function displayJid(jid: string | null | undefined): string {
  if (!jid) return '';
  return `@${jid.split('@')[0].split(':')[0]}`;
}

module.exports = { getContextInfo, getTargetJid, displayJid };

export {};
