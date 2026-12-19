import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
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

async function groupParticipants(ctx: CommandContext) {
  const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
  return Array.isArray(metadata?.participants) ? metadata.participants : [];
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

const shipCommand: CommandDefinition = {
  name: 'ship',
  category: 'Fun',
  description: 'Pair two group members',
  usage: 'ship [@mention] [@mention]',
  groupOnly: true,
  order: 31,
  handler: async (ctx) => {
    try {
      const participants = await groupParticipants(ctx);
      const participantJids = participants
        .map((participant: any) => groupHelpers.participantJid(participant))
        .filter(Boolean);

      const mentioned = groupHelpers.mentionedJids(ctx.msg);
      let first = '';
      let second = '';

      if (mentioned.length >= 2) {
        first = mentioned[0];
        second = mentioned[1];
      } else if (mentioned.length === 1) {
        first = ctx.userJid;
        second = mentioned[0];
      } else {
        if (participantJids.length < 2) return failed(ctx, 'I need at least two members to ship.');

        const pool = [...participantJids].sort(() => Math.random() - 0.5);
        first = pool[0];
        second = pool[1];
      }

      if (groupHelpers.normalizeJid(first) === groupHelpers.normalizeJid(second)) {
        return failed(ctx, 'Please choose two different people.');
      }

      const sorted = [groupHelpers.normalizeJid(first), groupHelpers.normalizeJid(second)].sort();
      const hash = crypto.createHash('sha256').update(sorted.join(':')).digest();
      const percent = 50 + (hash.readUInt16BE(0) % 51);

      const firstLabel = `@${groupHelpers.jidToNumber(first)}`;
      const secondLabel = `@${groupHelpers.jidToNumber(second)}`;

      return ctx.sock.sendMessage(
        ctx.sender,
        {
          text: `${firstLabel} + ${secondLabel}\n\nCompatibility: *${percent}%*`,
          mentions: [first, second],
          raw: true
        },
        { quoted: quotedTarget(ctx) }
      );
    } catch (err) {
      return failed(ctx, 'I could not ship anyone right now.');
    }
  }
};

module.exports = [hugCommand, slapCommand, shipCommand];
