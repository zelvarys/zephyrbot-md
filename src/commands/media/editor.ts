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
    description: 'Apply a gritty 1917 war-film look to an image',
    filter: "hue=s=0,eq=contrast=1.28:brightness=-0.06:gamma=0.95,curves=preset=medium_contrast,unsharp=5:5:0.8,vignette=PI/4,noise=alls=8:allf=t+u,format=gray,format=rgb24"
  },
  {
    name: 'blackpink',
    description: 'Give an image a black-and-pink glow',
    filter: "eq=contrast=1.15:saturation=1.4,colorbalance=rs=0.25:gs=-0.2:bs=0.18:rm=0.15:bm=0.12,split[a][b];[a]gblur=sigma=14[glow];[b][glow]blend=all_mode=screen:all_opacity=0.28,format=rgb24,vignette=PI/4,noise=alls=3:allf=t"
  },
  {
    name: 'devil',
    description: 'Give an image a hellish red glow',
    filter: "eq=contrast=1.3:brightness=-0.06:saturation=1.35,colorbalance=rs=0.3:gs=-0.18:bs=-0.22:rm=0.2:bm=-0.15,split[a][b];[a]gblur=sigma=16[glow];[b][glow]blend=all_mode=screen:all_opacity=0.22,format=rgb24,curves=r='0/0 0.5/0.65 1/1':g='0/0 0.5/0.28 1/0.75':b='0/0 0.5/0.22 1/0.7',vignette=PI/3.8,noise=alls=5:allf=t"
  },
  {
    name: 'fire',
    description: 'Set an image ablaze with fiery glow',
    filter: "eq=contrast=1.3:saturation=1.6:brightness=-0.02,colorbalance=rs=0.4:gs=-0.12:bs=-0.3:rm=0.2:bm=-0.15,curves=r='0/0 0.45/0.65 1/1':g='0/0 0.45/0.35 1/0.85':b='0/0 0.45/0.12 1/0.6',split[a][b];[a]gblur=sigma=18[glow];[b][glow]blend=all_mode=screen:all_opacity=0.3,format=rgb24,vignette=PI/3.8,noise=alls=6:allf=t+u"
  },
  {
    name: 'glitch',
    description: 'Apply a glitch effect to an image',
    filter: 'rgbashift=rh=8:bh=-8,noise=alls=10:allf=t'
  },
  {
    name: 'impressive',
    description: 'Give an image a punchy cinematic finish',
    filter: "eq=contrast=1.28:saturation=1.22:brightness=0.01,curves=preset=medium_contrast,unsharp=7:7:1.2,split[a][b];[a]gblur=sigma=12[glow];[b][glow]blend=all_mode=softlight:all_opacity=0.18,format=rgb24,vignette=PI/6"
  },
  {
    name: 'matrix',
    description: 'Turn an image into green digital rain',
    filter: "hue=s=0,colorchannelmixer=rr=0.05:gg=1:bb=0.05,eq=contrast=1.1:brightness=0.02,drawgrid=w=iw:h=4:t=1:c=0x00FF00@0.5,format=rgb24"
  },
  {
    name: 'light',
    description: 'Fill an image with soft light and bloom',
    filter: "eq=brightness=0.12:contrast=0.95:saturation=1.1,split[a][b];[a]gblur=sigma=28[glow];[b][glow]blend=all_mode=screen:all_opacity=0.35,format=rgb24,curves=preset=lighter,vignette=PI/6"
  },
  {
    name: 'metallic',
    description: 'Give an image a brushed-metal finish',
    filter: "hue=s=0.15,eq=contrast=1.45:brightness=0.02,curves=preset=strong_contrast,split[a][b];[a]format=gray,edgedetect=low=0.05:high=0.2,gblur=sigma=0.8,format=rgb24[edge];[b]format=rgb24[base];[base][edge]blend=all_mode=overlay:all_opacity=0.35,format=rgb24,colorbalance=rs=-0.06:gs=0.02:bs=0.1,unsharp=5:5:1.5,noise=alls=3:allf=t+u"
  },
  {
    name: 'neont',
    description: 'Make an image glow with neon colors',
    filter: "format=rgb24,eq=contrast=1.15:brightness=0.02,unsharp=7:7:1.2,split[a][b];[a]format=rgb24,gblur=sigma=18,format=rgb24,eq=brightness=0.18,format=rgb24[glow];[b]format=rgb24[base];[base][glow]blend=all_mode=screen:all_opacity=1.0,format=rgb24,vignette=PI/6"
  },
  {
    name: 'purplet',
    description: 'Give an image a dreamy purple haze',
    filter: "colorbalance=rs=0.18:gs=-0.15:bs=0.28:rm=0.12:bm=0.2,eq=contrast=1.2:saturation=1.25:brightness=-0.02,curves=r='0/0 0.5/0.55 1/1':g='0/0 0.5/0.32 1/0.85':b='0/0 0.5/0.6 1/1',split[a][b];[a]gblur=sigma=18[glow];[b][glow]blend=all_mode=screen:all_opacity=0.22,format=rgb24,vignette=PI/4.5,noise=alls=3:allf=t"
  },
  {
    name: 'snow',
    description: 'Cover an image in cold falling snow',
    filter: "eq=brightness=0.12:saturation=0.4:contrast=1.05,colorbalance=rs=-0.08:gs=0.02:bs=0.24,split[a][b];[a]gblur=sigma=12[glow];[b][glow]blend=all_mode=screen:all_opacity=0.2,format=rgb24,geq=lum='if(gt(random(1),0.99),255,lum(X,Y))':cb='cb(X,Y)':cr='cr(X,Y)',gblur=sigma=0.4,vignette=PI/4,noise=alls=14:allf=t"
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
        replies.missingInput(`${effect.name} (reply an image)`, config.prefix)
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
  usage: `${effect.name} (reply an image)`,
  order: 10 + index,
  handler: createHandler(effect)
}));

module.exports = commands;
