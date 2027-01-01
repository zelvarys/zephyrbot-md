const { getInteractiveResponse } = require('@whiskeysockets/baileys');
const config = require('../config');
const commandRouter = require('./commandRouter');
const gameRouter = require('./gameRouter');
const lobbyRouter = require('./lobbyRouter');
const adventureRouter = require('./adventureRouter');
const chatbotRouter = require('./chatbotRouter');
const mentions = require('../utils/mentionHelpers');
const state = require('../utils/stateHelpers');
const chatHistory = require('../utils/chatHistory');
const botState = require('../models/botStateModel');
const permissions = require('../core/permissions');
const reactions = require('../utils/messageReactions');
const groupModeration = require('../services/groupModeration');
const confirmations = require('../utils/confirmations');
const { markMessageRead } = require('../utils/readReceipts');
const { extractText, getMessageContextInfo } = require('../utils/messageHelpers');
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

  const ctx = getMessageContextInfo(msg);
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

  // History is recorded before the private mode gate so conversations are
  // still kept while the bot is in private mode.
  chatHistory.appendChatMessage(sender, userJid, text);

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

  const interactive = getInteractiveResponse(msg);
  if (interactive && await confirmations.handleResponse(sock, msg, sender, userJid, interactive)) {
    return;
  }

  if (await adventureRouter.routeAdventureReply(sock, msg, text, sender, userJid)) {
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
  return extractText(msg?.message);
}

module.exports = { routeMessage };
export {};
