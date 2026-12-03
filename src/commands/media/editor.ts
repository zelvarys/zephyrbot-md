import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const mediaProcessing = require('../../services/media/mediaProcessing');
const {
  downloadQuotedMedia,
  extensionForMedia
} = require('../../services/media/downloadHelpers');

interface Effect {
  name: string;
  description: string;
  filter: string;
}

const EFFECTS: Effect[] = [
  {
    name: '1917',
    description: 'Apply a muted 1917-style look',
    filter: 'hue=s=0,eq=contrast=1.2:brightness=-0.05:gamma=0.9'
  },
  {
    name: 'blackpink',
    description: 'Apply a black and pink tint',
    filter: 'eq=contrast=1.1:brightness=0.02,colorbalance=rs=0.1:gs=-0.05:bs=0.15'
  },
  {
    name: 'devil',
    description: 'Apply a red devil tint',
    filter: 'colorchannelmixer=rr=1.2:gg=0.6:bb=0.6,eq=contrast=1.2:brightness=-0.05'
  },
  {
    name: 'fire',
    description: 'Apply a warm fire tint',
    filter: 'colorbalance=rs=0.25:gs=-0.1:bs=-0.2,eq=contrast=1.2:saturation=1.5'
  },
  {
    name: 'glitch',
    description: 'Apply a glitch effect',
    filter: 'rgbashift=rh=8:bh=-8,noise=alls=10:allf=t'
  },
  {
    name: 'hacker',
    description: 'Apply a green hacker tint',
    filter: 'colorchannelmixer=rr=0.5:gg=1.2:bb=0.5,eq=contrast=1.1:brightness=-0.02'
  },
  {
    name: 'ice',
    description: 'Apply a cold blue tint',
    filter: 'colorbalance=rs=-0.1:gs=0.05:bs=0.3,eq=brightness=0.05:saturation=0.8'
  },
  {
    name: 'impressive',
    description: 'Boost contrast and sharpness',
    filter: 'eq=contrast=1.2:saturation=1.2:brightness=0.02,unsharp=5:5:1.0'
  },
  {
    name: 'leaves',
    description: 'Apply a leafy green tint',
    filter: 'colorchannelmixer=rr=0.7:gg=1.2:bb=0.7,eq=saturation=1.2'
  },
  {
    name: 'light',
    description: 'Brighten the image',
    filter: 'eq=brightness=0.15:contrast=1.05:saturation=1.1'
  },
  {
    name: 'matrix',
    description: 'Apply a matrix green effect',
    filter: 'colorchannelmixer=rr=0:gg=1.3:bb=0,eq=contrast=1.3:brightness=-0.05,noise=alls=15:allf=t'
  },
  {
    name: 'metallic',
    description: 'Apply a metallic look',
    filter: 'eq=contrast=1.3:saturation=0.3:brightness=0.05,unsharp=5:5:1.2'
  },
  {
    name: 'neont',
    description: 'Apply a neon tint',
    filter: 'eq=contrast=1.3:saturation=2.0:brightness=0.05,colorbalance=rs=0.1:gs=-0.1:bs=0.2'
  },
  {
    name: 'purplet',
    description: 'Apply a purple tint',
    filter: 'colorchannelmixer=rr=1.1:gg=0.7:bb=1.3,eq=saturation=1.3'
  },
  {
    name: 'sand',
    description: 'Apply a sandy tint',
    filter: 'colorbalance=rs=0.2:gs=0.1:bs=-0.2,eq=saturation=0.7:contrast=1.1'
  },
  {
    name: 'snow',
    description: 'Apply a snowy effect',
    filter: 'eq=brightness=0.12:saturation=0.4,noise=alls=8:allf=t'
  },
  {
    name: 'thunder',
    description: 'Apply a stormy blue effect',
    filter: 'colorbalance=rs=-0.1:gs=0.05:bs=0.35,eq=contrast=1.3:brightness=0.02,unsharp=5:5:1.0'
  }
];

function createHandler(effect: Effect) {
  return async (ctx: CommandContext) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput(`${effect.name} (reply to an image)`, config.prefix)
      );
    }

    if (media.type !== 'image' && media.type !== 'sticker') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Reply to an image or sticker.')
      );
    }

    try {
      let buffer = media.buffer;
      let extension = extensionForMedia(media);

      if (media.type === 'sticker') {
        buffer = await mediaProcessing.convertToImage(buffer, extension, 'png');
        extension = 'png';
      }

      const image = await mediaProcessing.applyImageEffect(buffer, extension, effect.filter);
      return await ctx.sock.sendMessage(ctx.sender, { image }, { quoted: ctx.msg });
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  };
}

const commands: CommandDefinition[] = EFFECTS.map((effect, index) => ({
  name: effect.name,
  category: 'Media Editor',
  description: effect.description,
  usage: `${effect.name} (reply to an image)`,
  order: 10 + index,
  handler: createHandler(effect)
}));

module.exports = commands;
