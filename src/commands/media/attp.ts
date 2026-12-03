import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const mediaProcessing = require('../../services/media/mediaProcessing');
const { getQuotedText } = require('../../utils/messageHelpers');

const attpCommand: CommandDefinition = {
  name: 'attp',
  category: 'Media',
  description: 'Create an animated text sticker',
  usage: 'attp <text>',
  order: 14,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const text = (fullText || getQuotedText(msg) || '').trim();

    if (!text) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('attp <text>', config.prefix)
      );
    }

    if (text.length > 40) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('Please keep it under 40 characters.')
      );
    }

    try {
      const sticker = await mediaProcessing.createAttpSticker(text);
      return await sock.sendMessage(sender, { sticker }, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

module.exports = [attpCommand];
