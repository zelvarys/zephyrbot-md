import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const afk = require('../../models/afkModel');

const afkCommand: CommandDefinition = {
  name: 'afk',
  category: 'General',
  description: 'Set or clear your away status',
  usage: 'afk on <reason> or afk off',
  order: 44,
  handler: async ({ sock, msg, sender, userJid, args }: CommandContext) => {
    if (args.length === 0) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput(['afk on <reason>', 'afk off'], config.prefix)
      );
    }

    const mode = (args[0] || '').toLowerCase();

    if (mode === 'off' || mode === 'stop' || mode === 'clear') {
      const removed = afk.remove(userJid);

      return replies.reply(
        sock,
        msg,
        sender,
        removed ? 'AFK status removed.' : 'You are not AFK.'
      );
    }

    const reason = (mode === 'on' ? args.slice(1) : args).join(' ').trim();

    if (!reason) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput(['afk on <reason>', 'afk off'], config.prefix)
      );
    }

    afk.set(userJid, reason, sender);

    return replies.reply(
      sock,
      msg,
      sender,
      `*AFK set*\nReason: ${reason}\nI will let people know when they mention you.`
    );
  }
};

module.exports = [afkCommand];
