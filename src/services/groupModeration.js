const config = require('../config');
const groupSettings = require('../models/groupSettingsModel');
const permissions = require('../core/permissions');
const registry = require('../core/commandRegistry');
const groupHelpers = require('../utils/groupHelpers');
const { extractText } = require('../utils/messageHelpers');

const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/)/i;

const ANTI_FLAGS = [
  'antigame',
  'antilink',
  'antispam',
  'antisticker'
];

const spamTracker = new Map();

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

function commandName(text) {
  if (!text || !text.startsWith(config.prefix)) return null;
  return text.slice(config.prefix.length).trim().split(/\s+/)[0].toLowerCase() || null;
}

function isGameCommand(text) {
  const name = commandName(text);
  if (!name) return false;
  registry.loadAll();
  return registry.get(name)?.category === 'Games';
}

function containsBannedWord(text, words) {
  if (!text || !Array.isArray(words) || words.length === 0) return false;
  const lower = text.toLowerCase();
  return words.some((word) => word && lower.includes(String(word).toLowerCase()));
}

function isSpam(groupJid, userJid, text) {
  const key = `${groupJid}:${normalize(userJid)}`;
  const now = Date.now();
  const entry = spamTracker.get(key) || { times: [], last: '' };

  entry.times = entry.times.filter((time) => now - time < 5000);
  entry.times.push(now);

  let spam = entry.times.length > 5;

  if (text && text === entry.last && entry.times.length >= 3) spam = true;

  entry.last = text;
  spamTracker.set(key, entry);

  if (spamTracker.size > 1000) {
    for (const [tracked, value] of spamTracker) {
      if (now - Math.max(...value.times) > 60000) spamTracker.delete(tracked);
    }
  }

  return spam;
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
  } else if (settings.antigame && isGameCommand(text)) {
    reason = 'game command';
  } else if (settings.antispam && isSpam(groupJid, userJid, text)) {
    reason = 'spam';
  }

  if (!reason) return false;

  await removeMessage(sock, msg);
  return true;
}

module.exports = {
  ANTI_FLAGS,
  enforce
};
