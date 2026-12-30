const groupSettings = require('../models/groupSettingsModel');
const permissions = require('../core/permissions');
const groupHelpers = require('../utils/groupHelpers');
const { extractText } = require('../utils/messageHelpers');

const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/)/i;

const ANTI_FLAGS = [
  'antilink',
  'antisticker'
];

function isGroupJid(jid) {
  return typeof jid === 'string' && jid.endsWith('@g.us');
}

function normalize(jid) {
  return groupHelpers.normalizeJid(jid);
}

function messageText(message) {
  return extractText(message);
}

function isSticker(message) {
  return Boolean(message?.stickerMessage);
}

function containsBannedWord(text, words) {
  if (!text || !Array.isArray(words) || words.length === 0) return false;
  const lower = text.toLowerCase();
  return words.some((word) => word && lower.includes(String(word).toLowerCase()));
}

async function isPrivileged(sock, groupJid, userJid) {
  if (permissions.isOwner(userJid) || permissions.isSudo(userJid)) return true;
  return permissions.isGroupAdmin(sock, groupJid, userJid);
}

async function removeMessage(sock, msg) {
  try {
    await sock.sendMessage(msg.key.remoteJid, { delete: msg.key });
  } catch (err) {
    // The message may already be gone.
  }
}

async function enforce(sock, msg, groupJid, userJid) {
  if (!isGroupJid(groupJid)) return false;

  const settings = groupSettings.get(groupJid);
  const text = messageText(msg.message);
  const hasAnti =
    ANTI_FLAGS.some((flag) => settings[flag] === true) ||
    (Array.isArray(settings.bannedWords) && settings.bannedWords.length > 0);

  if (!hasAnti) return false;

  if (containsBannedWord(text, settings.bannedWords)) {
    await removeMessage(sock, msg);
    return true;
  }

  if (await isPrivileged(sock, groupJid, userJid)) return false;

  let reason = null;

  if (settings.antisticker && isSticker(msg.message)) {
    reason = 'sticker';
  } else if (settings.antilink && LINK_RE.test(text)) {
    reason = 'link';
  }

  if (!reason) return false;

  await removeMessage(sock, msg);

  const detail = reason === 'link'
    ? { flag: 'antilink', subject: 'link' }
    : { flag: 'antisticker', subject: 'sticker' };

  try {
    await sock.sendMessage(groupJid, {
      text: `@${groupHelpers.jidToNumber(userJid)}, *${detail.flag}* is currently on.\n✓ Your ${detail.subject} has been removed`,
      mentions: [userJid]
    });
  } catch (err) {
    // The notice is best-effort.
  }

  return true;
}

module.exports = {
  ANTI_FLAGS,
  enforce
};
