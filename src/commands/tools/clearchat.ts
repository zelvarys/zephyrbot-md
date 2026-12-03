import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');

const clearchatCommand: CommandDefinition = {
  name: 'clearchat',
  category: 'Tools',
  description: 'Delete recent bot messages in this chat',
  usage: 'clearchat',
  adminOnly: true,
  order: 20,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const tracked = global.botMessageChats || new Map();
    const entries = [...tracked.entries()]
      .filter(([, chatJid]) => chatJid === sender)
      .slice(-50);

    if (entries.length === 0) {
      return replies.reply(sock, msg, sender, 'There are no recent bot messages to clear.');
    }

    let deleted = 0;

    for (const [messageId] of entries) {
      try {
        await sock.sendMessage(sender, {
          delete: { remoteJid: sender, fromMe: true, id: messageId }
        });
        tracked.delete(messageId);
        global.botMessageIds.delete(messageId);
        deleted++;
      } catch (err) {
        // Some messages may be too old or already deleted.
      }

      await new Promise((resolve) => setTimeout(resolve, 80));
    }

    return replies.reply(sock, msg, sender, `Cleared ${deleted} bot message(s).`);
  }
};

module.exports = [clearchatCommand];
