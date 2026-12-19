import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const replies = require('../../utils/replyHelpers');
const { quotedTarget } = require('../../utils/replyTarget');
const { contentDir } = require('../../config/appConstants');
const { convertGifToVideo } = require('../../services/media/mediaProcessing');

const SLAP_GIF_DIR = path.join(contentDir, 'slap_gifs');

function failed(ctx: CommandContext, reason?: string) {
  return replies.plainReply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.invalidInput(reason)
  );
}

function pickSlapGif(): Buffer | null {
  try {
    const files = fs
      .readdirSync(SLAP_GIF_DIR)
      .filter((name: string) => name.toLowerCase().endsWith('.gif'))
      .sort();

    if (files.length === 0) return null;

    const file = files[crypto.randomInt(files.length)];
    const gif = fs.readFileSync(path.join(SLAP_GIF_DIR, file));
    return gif.length > 0 ? gif : null;
  } catch (err) {
    return null;
  }
}

async function sendSlapGif(ctx: CommandContext) {
  try {
    const gif = pickSlapGif();
    if (!gif) {
      return failed(ctx, 'I could not find a GIF right now.');
    }

    const video = await convertGifToVideo(gif);
    return ctx.sock.sendMessage(
      ctx.sender,
      { video, gifPlayback: true, raw: true } as any,
      { quoted: quotedTarget(ctx) }
    );
  } catch (err) {
    return failed(ctx, 'I could not send a GIF right now.');
  }
}

const slapCommand: CommandDefinition = {
  name: 'slap',
  category: 'Fun',
  description: 'Send a random slap GIF',
  usage: 'slap [@mention]',
  order: 30,
  handler: (ctx) => sendSlapGif(ctx)
};

module.exports = [slapCommand];
