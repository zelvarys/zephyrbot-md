const { getInteractiveResponse } = require('@whiskeysockets/baileys');
const config = require('../config');
const commandRouter = require('./commandRouter');
const gameRouter = require('./gameRouter');
const lobbyRouter = require('./lobbyRouter');
const chatbotRouter = require('./chatbotRouter');
const mentions = require('../utils/mentionHelpers');
const state = require('../utils/stateHelpers');
const afkModel = require('../models/afkModel');
const botState = require('../models/botStateModel');
const permissions = require('../core/permissions');
const reactions = require('../utils/messageReactions');
const groupModeration = require('../services/groupModeration');
const confirmations = require('../utils/confirmations');
const { markMessageRead } = require('../utils/readReceipts');
const { notifyBannedUser } = require('../utils/bannedNotice');

function sameUser(first: string, second: string): boolean {
  const normalize = (value: string) => String(value || '').split('@')[0].split(':')[0];
  return Boolean(first) && normalize(first) === normalize(second);
}

async function routeMessage(sock, bot, msg, stats) {
  const sender = msg.key.remoteJid;
  const text = extractMessageText(msg);
  const isGroup = sender.endsWith('@g.us');
  const userJid = msg.key.participant || sender;
  const selfIds = [
    sock.user?.id,
    sock.user?.lid,
    sock.authState?.creds?.me?.lid,
    bot?.botUserId
  ].filter(Boolean);
  const isSelf = selfIds.some((jid: string) => sameUser(userJid, jid));

  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const repliedToMessageId = ctx?.stanzaId;

  if (botState.getFlag('autoread') && !isSelf) {
    await markMessageRead(sock, msg.key);
  }

  if (botState.isBanned(userJid)) {
    await notifyBannedUser(sock, isGroup ? userJid : sender);
    return;
  }

  if (isGroup) {
    if (global.groupData[sender]) {
      global.groupData[sender].lastActivity = new Date();
    } else {
      global.groupData[sender] = {
        name: 'Unknown Group',
        participants: [],
        lastActivity: new Date(),
        lastFetched: 0
      };
      fetchGroupMetadata(sock, sender).catch(() => {});
    }
  }

  if (global.botMode === 'private' && !isSelf) {
    const allowed =
      permissions.isOwner(userJid) ||
      permissions.isSudo(userJid) ||
      botState.isPermitted(userJid);

    if (!allowed) {
      if (text && text.startsWith(config.prefix)) {
        await sock.sendMessage(sender, {
          text: '✗ Bot is in Private mode!'
        }, { quoted: msg });
      }
      return;
    }
  }

  if (isGroup && !isSelf && await groupModeration.enforce(sock, msg, sender, userJid)) return;

  // History is only recorded for messages that make it past the private
  // mode, ban, and moderation gates, so summaries never include traffic the
  // bot should not have been reading in the first place.
  storeChatHistory(sender, userJid, text);

  await handleAfk(sock, msg, text, sender, userJid);

  const interactive = getInteractiveResponse(msg);
  if (interactive && await confirmations.handleResponse(sock, msg, sender, userJid, interactive)) {
    return;
  }

  // Lobby routing comes first. It owns messages within an active lobby.
  if (global.gameLobbies.has(sender)) {
    const handled = await lobbyRouter.routeLobby(sock, msg, text, sender, userJid);
    if (handled) return;
  }

  const isTagged = mentions.isBotMentioned(msg, text);
  const isReplyToBot = state.isReplyToBot(msg);

  if (text && text.startsWith(config.prefix)) {
    if (stats) stats.commandsExecuted++;
    return commandRouter.routeCommand(sock, bot, msg, text, sender, userJid, isGroup);
  }

  if (text) {
    if (global.autoreact) {
      const choices = ['❤️', '👍', '🔥', '✨', '😂', '💯', '🙌', '😎'];
      const emoji = choices[Math.floor(Math.random() * choices.length)];
      await reactions.applyReaction(sock, sender, msg.key, emoji);
    }

    const handled = await gameRouter.routeGameAnswer(
      sock, msg, text, sender, userJid, repliedToMessageId
    );
    if (handled) {
      if (stats) stats.commandsExecuted++;
      return;
    }
  }

  return chatbotRouter.routeChatbot(
    sock, msg, text, sender, userJid, isGroup, isReplyToBot, isTagged, stats
  );
}

function isAfkCommand(text) {
  if (!text) return false;

  const lower = text.trim().toLowerCase();
  const base = `${config.prefix}afk`.toLowerCase();
  return lower === base || lower.startsWith(`${base} `);
}

async function handleAfk(sock, msg, text, sender, userJid) {
  // Any message clears the sender's AFK status, except the afk command
  // itself, which owns setting and clearing it.
  if (!isAfkCommand(text)) {
    afkModel.remove(userJid);
  }

  // Commands should not trigger AFK notices for the people they mention.
  if (text && text.startsWith(config.prefix)) return;

  const contextInfo = msg.message?.extendedTextMessage?.contextInfo;
  const targets = new Set<string>();

  if (Array.isArray(contextInfo?.mentionedJid)) {
    for (const jid of contextInfo.mentionedJid) targets.add(jid);
  }

  if (contextInfo?.participant) targets.add(contextInfo.participant);

  for (const target of targets) {
    if (target === userJid) continue;

    const entry = afkModel.get(target);
    if (!entry) continue;

    const label = `@${target.split('@')[0].split(':')[0]}`;
    const since = entry.since
      ? `${new Date(entry.since).toISOString().replace('T', ' ').slice(0, 16)} UTC`
      : 'Unknown';

    await sock.sendMessage(
      sender,
      {
        text: `*AFK*\n${label} is away.\nReason: ${entry.reason || 'Away'}\nSince: ${since}`,
        mentions: [target]
      },
      { quoted: msg }
    );
  }
}

async function fetchGroupMetadata(sock, jid) {
  try {
    const meta = await sock.groupMetadata(jid);
    global.groupData[jid] = {
      name: meta.subject,
      participants: meta.participants,
      lastActivity: new Date(),
      lastFetched: Date.now()
    };
  } catch (err) {
    // Leave placeholder in place — it will be retried on next refresh.
  }
}

function extractMessageText(msg) {
  if (msg.message?.conversation) return msg.message.conversation;
  if (msg.message?.extendedTextMessage?.text) return msg.message.extendedTextMessage.text;
  if (msg.message?.imageMessage?.caption) return msg.message.imageMessage.caption;
  if (msg.message?.videoMessage?.caption) return msg.message.videoMessage.caption;
  if (msg.message?.documentMessage?.caption) return msg.message.documentMessage.caption;
  return '';
}

function storeChatHistory(sender, userJid, text) {
  if (!text || !text.trim()) return;

  if (!global.chatHistory[sender]) global.chatHistory[sender] = [];

  global.chatHistory[sender].push({
    sender: userJid,
    text,
    timestamp: Date.now()
  });

  if (global.chatHistory[sender].length > 50) {
    global.chatHistory[sender].shift();
  }
}

module.exports = { routeMessage };
export {};
