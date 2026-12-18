import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');
const confirmations = require('../../utils/confirmations');

const clearchatCommand: CommandDefinition = {
  name: 'clearchat',
  category: 'Tools',
  description: 'Delete recent bot messages in this chat',
  usage: 'clearchat',
  adminOnly: true,
  order: 20,
  handler: async ({ sock, msg, sender, userJid }: CommandContext) => {
    const tracked = global.botMessageChats || new Map<string, string>();
    const entries = [...tracked.entries()]
      .filter(([, chatJid]) => chatJid === sender)
      .slice(-50);

    if (entries.length === 0) {
      return replies.reply(sock, msg, sender, '✗ There are no recent bot messages to clear.');
    }

    const token = confirmations.create(sender, userJid, {
      command: 'clearchat',
      onConfirm: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
        const targets = entries;
        let deleted = 0;

        for (const [messageId] of targets) {
          try {
            const result = await activeSock.sendMessage(activeSender, {
              delete: { remoteJid: activeSender, fromMe: true, id: messageId }
            });

            if (!result) continue;

            tracked.delete(messageId);
            global.botMessageIds.delete(messageId);
            deleted++;
          } catch (err) {
            // Some messages may be too old or already deleted.
          }

          await new Promise((resolve) => setTimeout(resolve, 80));
        }

        if (deleted === 0) {
          return replies.plainReply(
            activeSock,
            activeMsg,
            activeSender,
            '✗ No bot messages could be deleted.'
          );
        }

        const skipped = targets.length - deleted;
        const suffix = skipped > 0 ? `\nSkipped ${skipped} message(s) that could not be deleted.` : '';

        return replies.plainReply(
          activeSock,
          activeMsg,
          activeSender,
          `✓ Cleared ${deleted} bot message(s).${suffix}`
        );
      },
      onCancel: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
        await replies.plainReply(activeSock, activeMsg, activeSender, 'Clear chat cancelled.');
      }
    });

    return confirmations.prompt(sock, msg, sender, {
      body: `*Clear chat?*\n\nThis will delete up to ${entries.length} recent bot message(s) in this chat.`,
      footer: 'Only bot messages will be removed.',
      confirmText: 'Clear',
      cancelText: null,
      token
    });
  }
};

module.exports = [clearchatCommand];
