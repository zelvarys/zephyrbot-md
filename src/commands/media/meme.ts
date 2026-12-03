import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const mediaProcessing = require('../../services/media/mediaProcessing');
const {
  downloadQuotedMedia,
  extensionForMedia
} = require('../../services/media/downloadHelpers');

const memeCommand: CommandDefinition = {
  name: 'meme',
  category: 'Media',
  description: 'Add top and bottom text to an image',
  usage: 'meme <top> | <bottom> (reply to an image)',
  order: 15,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const text = (fullText || '').trim();

    if (!text) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('meme <top> | <bottom> (reply to an image)', config.prefix)
      );
    }

    const media = await downloadQuotedMedia(sock, msg);

    if (!media) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('meme <top> | <bottom> (reply to an image)', config.prefix)
      );
    }

    if (media.type !== 'image') {
      return replies.reply(sock, msg, sender, replies.invalidInput('Reply to an image.'));
    }

    const parts = text.split('|');
    const top = (parts[0] || '').trim().slice(0, 100);
    const bottom = (parts[1] || '').trim().slice(0, 100);

    if (!top && !bottom) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('meme <top> | <bottom> (reply to an image)', config.prefix)
      );
    }

    try {
      const image = await mediaProcessing.createMeme(
        media.buffer,
        extensionForMedia(media),
        top,
        bottom
      );
      return await sock.sendMessage(sender, { image }, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

module.exports = [memeCommand];
