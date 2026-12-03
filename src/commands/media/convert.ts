import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const mediaProcessing = require('../../services/media/mediaProcessing');
const {
  downloadQuotedMedia,
  extensionForMedia
} = require('../../services/media/downloadHelpers');

function missing(ctx: CommandContext, usage: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

const toimgCommand: CommandDefinition = {
  name: 'toimg',
  category: 'Media',
  description: 'Convert a sticker to an image',
  usage: 'toimg (reply to a sticker)',
  order: 10,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) return missing(ctx, 'toimg (reply to a sticker)');

    if (media.type !== 'sticker' && media.type !== 'image') {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput('Reply to a sticker or image.'));
    }

    try {
      const image = await mediaProcessing.convertToImage(
        media.buffer,
        extensionForMedia(media),
        'png'
      );
      return await ctx.sock.sendMessage(ctx.sender, { image }, { quoted: ctx.msg });
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const tojpegCommand: CommandDefinition = {
  name: 'tojpeg',
  category: 'Media',
  description: 'Convert media to a JPEG image',
  usage: 'tojpeg (reply to a sticker or image)',
  order: 11,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) return missing(ctx, 'tojpeg (reply to a sticker or image)');

    if (media.type !== 'sticker' && media.type !== 'image') {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput('Reply to a sticker or image.'));
    }

    try {
      const image = await mediaProcessing.convertToImage(
        media.buffer,
        extensionForMedia(media),
        'jpg'
      );
      return await ctx.sock.sendMessage(ctx.sender, { image }, { quoted: ctx.msg });
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const togifCommand: CommandDefinition = {
  name: 'togif',
  category: 'Media',
  description: 'Convert a video or sticker to a GIF',
  usage: 'togif (reply to a video or sticker)',
  order: 12,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) return missing(ctx, 'togif (reply to a video or sticker)');

    if (media.type !== 'video' && media.type !== 'sticker') {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput('Reply to a video or animated sticker.'));
    }

    try {
      const gif = await mediaProcessing.convertToGif(
        media.buffer,
        extensionForMedia(media)
      );
      return await ctx.sock.sendMessage(
        ctx.sender,
        { video: gif, gifPlayback: true, mimetype: 'image/gif' },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const tomp3Command: CommandDefinition = {
  name: 'tomp3',
  category: 'Media',
  description: 'Extract audio as MP3',
  usage: 'tomp3 (reply to a video or audio message)',
  order: 13,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) return missing(ctx, 'tomp3 (reply to a video or audio message)');

    if (media.type !== 'video' && media.type !== 'audio') {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput('Reply to a video or audio message.'));
    }

    try {
      const audio = await mediaProcessing.convertToMp3(
        media.buffer,
        extensionForMedia(media)
      );
      return await ctx.sock.sendMessage(
        ctx.sender,
        { audio, mimetype: 'audio/mpeg', fileName: 'audio.mp3', ptt: false },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

module.exports = [toimgCommand, tojpegCommand, togifCommand, tomp3Command];
