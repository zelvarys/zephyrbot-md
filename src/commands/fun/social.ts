import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const replies = require('../../utils/replyHelpers');
const { quotedTarget } = require('../../utils/replyTarget');
const { contentDir } = require('../../config/appConstants');
const { convertGifToVideo } = require('../../services/media/mediaProcessing');

const GIF_DIRECTORIES = {
  hug: path.join(contentDir, 'hug_gifs'),
  slap: path.join(contentDir, 'slap_gifs')
};

function failed(ctx: CommandContext, reason?: string) {
  return replies.plainReply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.invalidInput(reason)
  );
}

function pickLocalGif(kind: 'hug' | 'slap'): Buffer | null {
  try {
    const directory = GIF_DIRECTORIES[kind];
    const files = fs
      .readdirSync(directory)
      .filter((name: string) => name.toLowerCase().endsWith('.gif'))
      .sort();

    if (files.length === 0) return null;

    const file = files[crypto.randomInt(files.length)];
    const gif = fs.readFileSync(path.join(directory, file));
    return gif.length > 0 ? gif : null;
  } catch (err) {
    return null;
  }
}

async function sendReactionGif(ctx: CommandContext, kind: 'hug' | 'slap') {
  try {
    const gif = pickLocalGif(kind);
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

const hugCommand: CommandDefinition = {
  name: 'hug',
  category: 'Fun',
  description: 'Send a random hug GIF',
  usage: 'hug [@mention]',
  order: 29,
  handler: (ctx) => sendReactionGif(ctx, 'hug')
};

const slapCommand: CommandDefinition = {
  name: 'slap',
  category: 'Fun',
  description: 'Send a random slap GIF',
  usage: 'slap [@mention]',
  order: 30,
  handler: (ctx) => sendReactionGif(ctx, 'slap')
};

module.exports = [hugCommand, slapCommand];
