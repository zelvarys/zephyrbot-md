const { proto } = require('@whiskeysockets/baileys');
const config = require('../config');
const groupSettings = require('../models/groupSettingsModel');
const permissions = require('../core/permissions');
const registry = require('../core/commandRegistry');
const groupHelpers = require('../utils/groupHelpers');
const { extractText, getMentionedJids } = require('../utils/messageHelpers');

const LINK_RE = /(https?:\/\/|www\.|chat\.whatsapp\.com\/|wa\.me\/)/i;
const SCAM_RE = /(free (crypto|bitcoin|money)|double your|investment plan|click (this|the) link|airdrop|giveaway|claim (your|now))/i;
const BEG_RE = /(please (send|give|transfer) me|send me (money|airtime|data)|abeg|begging)/i;
const OTHER_BOT_RE = /^[!./#]([a-z0-9_-]+)/i;

const ANTI_FLAGS = [
  'antibeg',
  'antibot',
  'antidelete',
  'antiedit',
  'antigame',
  'antilink',
  'antiscam',
  'antispam',
  'antisticker',
  'antitag',
  'antivideo',
  'antivv',
  'antivn'
];

const messageCache = new Map();
const spamTracker = new Map();
const suppressedDeletes = new Set();
const MAX_CACHE = 500;

function isGroupJid(jid) {
  return typeof jid === 'string' && jid.endsWith('@g.us');
}

function normalize(jid) {
  return groupHelpers.normalizeJid(jid);
}

function messageText(message) {
  return extractText(message);
}

function isViewOnce(message) {
  if (!message) return false;
  if (
    message.viewOnceMessage ||
    message.viewOnceMessageV2 ||
    message.viewOnceMessageV2Extension
  ) {
    return true;
  }

  return Boolean(
    message.imageMessage?.viewOnce ||
    message.videoMessage?.viewOnce
  );
}

function isVoiceNote(message) {
  return message?.audioMessage?.ptt === true;
}

function isSticker(message) {
  return Boolean(message?.stickerMessage);
}

function isVideo(message) {
  return Boolean(message?.videoMessage);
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

function looksLikeOtherBot(text) {
  const match = String(text || '').match(OTHER_BOT_RE);
  if (!match) return false;
  registry.loadAll();
  return !registry.get(match[1].toLowerCase());
}

function containsBannedWord(text, words) {
  if (!text || !Array.isArray(words) || words.length === 0) return false;
  const lower = text.toLowerCase();
  return words.some((word) => word && lower.includes(String(word).toLowerCase()));
}

function isBannedCountry(userJid, countries) {
  if (!Array.isArray(countries) || countries.length === 0) return false;
  const number = normalize(userJid);
  return countries.some((code) => number.startsWith(String(code).replace(/\D/g, '')));
}

function isMuted(settings, userJid) {
  if (!Array.isArray(settings.mutedUsers)) return false;
  const id = normalize(userJid);
  return settings.mutedUsers.some((entry) => normalize(entry) === id);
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
  suppressedDeletes.add(msg.key.id);

  try {
    await sock.sendMessage(msg.key.remoteJid, { delete: msg.key });
  } catch (err) {
    // The message may already be gone.
  }
}

function remember(msg) {
  if (!isGroupJid(msg?.key?.remoteJid) || !msg.key.id) return;

  messageCache.set(msg.key.id, {
    message: msg.message,
    sender: msg.key.participant || msg.key.remoteJid,
    text: messageText(msg.message),
    timestamp: Date.now()
  });

  if (messageCache.size > MAX_CACHE) {
    const oldest = messageCache.keys().next().value;
    messageCache.delete(oldest);
  }
}

async function enforce(sock, msg, groupJid, userJid) {
  if (!isGroupJid(groupJid)) return false;

  const settings = groupSettings.get(groupJid);
  const text = messageText(msg.message);
  const muted = isMuted(settings, userJid);
  const hasAnti =
    muted ||
    ANTI_FLAGS.some((flag) => settings[flag] === true) ||
    (settings.banword === true && Array.isArray(settings.bannedWords)) ||
    (settings.bancountry === true && Array.isArray(settings.bannedCountries));

  if (!hasAnti) return false;
  if (await isPrivileged(sock, groupJid, userJid)) return false;

  let reason = null;

  if (muted) {
    reason = 'muted';
  } else if (settings.antivv && isViewOnce(msg.message)) {
    reason = 'view-once';
  } else if (settings.antivn && isVoiceNote(msg.message)) {
    reason = 'voice-note';
  } else if (settings.antisticker && isSticker(msg.message)) {
    reason = 'sticker';
  } else if (settings.antivideo && isVideo(msg.message)) {
    reason = 'video';
  } else if (settings.antitag && getMentionedJids(msg).length >= 5) {
    reason = 'mass mention';
  } else if (settings.antilink && LINK_RE.test(text)) {
    reason = 'link';
  } else if (settings.banword && containsBannedWord(text, settings.bannedWords)) {
    reason = 'banned word';
  } else if (settings.bancountry && isBannedCountry(userJid, settings.bannedCountries)) {
    reason = 'banned country';
  } else if (settings.antigame && isGameCommand(text)) {
    reason = 'game command';
  } else if (settings.antibot && looksLikeOtherBot(text)) {
    reason = 'bot-like message';
  } else if (settings.antiscam && SCAM_RE.test(text)) {
    reason = 'scam';
  } else if (settings.antibeg && BEG_RE.test(text)) {
    reason = 'begging';
  } else if (settings.antispam && isSpam(groupJid, userJid, text)) {
    reason = 'spam';
  }

  if (!reason) return false;

  await removeMessage(sock, msg);
  return true;
}

async function handleMessageUpdate(sock, update) {
  const key = update?.key;
  const value = update?.update || {};
  const groupJid = key?.remoteJid;
  const protocol = value.message?.protocolMessage;

  if (!isGroupJid(groupJid) || !protocol) return;

  const originalId = protocol.key?.id;
  if (!originalId) return;

  const settings = groupSettings.get(groupJid);

  if (protocol.type === proto.Message.ProtocolMessage.Type.REVOKE) {
    if (suppressedDeletes.has(originalId)) {
      suppressedDeletes.delete(originalId);
      return;
    }

    if (!settings.antidelete || key.fromMe || protocol.key?.fromMe) return;

    const cached = messageCache.get(originalId);
    if (!cached) return;

    try {
      if (cached.message) {
        await sock.sendMessage(groupJid, {
          forward: {
            key: {
              remoteJid: groupJid,
              fromMe: false,
              id: originalId,
              participant: cached.sender
            },
            message: cached.message
          },
          force: true
        });
      }

      await sock.sendMessage(groupJid, {
        text: `🗑️ Anti-delete: a message from @${normalize(cached.sender)} was removed.`,
        mentions: [cached.sender]
      });
    } catch (err) {
      // Best-effort restoration.
    }
    return;
  }

  if (protocol.type === proto.Message.ProtocolMessage.Type.MESSAGE_EDIT) {
    if (!settings.antiedit || key.fromMe) return;

    const cached = messageCache.get(originalId);
    const before = cached?.text || 'unknown';
    const after = messageText(protocol.editedMessage);

    if (before === after) return;

    try {
      await sock.sendMessage(groupJid, {
        text: [
          '✏️ Anti-edit: a message was changed.',
          `Before: ${before || '[media]'}`,
          `After: ${after || '[media]'}`
        ].join('\n'),
        ...(cached?.sender ? { mentions: [cached.sender] } : {})
      });
    } catch (err) {
      // Best-effort notification.
    }

    if (cached) {
      cached.text = after;
      cached.message = protocol.editedMessage || cached.message;
    }
  }
}

module.exports = {
  ANTI_FLAGS,
  enforce,
  remember,
  handleMessageUpdate
};
