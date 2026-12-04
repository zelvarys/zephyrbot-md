import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const ytdlp = require('../../services/media/ytdlpRunner');
const musicDownloader = require('../../services/media/musicDownloader');
const { getJson, getText } = require('../../services/external/httpClient');
const mediaCommands = require('../mediaCommands');

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Unknown';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours ? `${hours}h ${minutes}m ${secs}s` : `${minutes}m ${secs}s`;
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function missing(ctx: CommandContext, usage: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function readUrl(ctx: CommandContext, usage: string): string | null {
  const url = (ctx.fullText || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return url;
}

async function sendResult(ctx: CommandContext, result: any, fallbackTitle: string) {
  if (!result || !result.success || !result.buffer) {
    return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
  }

  const title = result.title || fallbackTitle;
  const type = result.format === 'mp3' ? 'audio/mpeg' : result.type || 'application/octet-stream';
  const fileName = result.fileName || (result.format === 'mp3' ? 'audio.mp3' : 'file.bin');

  if (type.startsWith('video/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { video: result.buffer, caption: title },
      { quoted: ctx.msg }
    );
  }

  if (type.startsWith('image/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { image: result.buffer, caption: title },
      { quoted: ctx.msg }
    );
  }

  if (type.startsWith('audio/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { audio: result.buffer, mimetype: type, fileName, ptt: false },
      { quoted: ctx.msg }
    );
  }

  return ctx.sock.sendMessage(
    ctx.sender,
    { document: result.buffer, mimetype: type, fileName, caption: title },
    { quoted: ctx.msg }
  );
}

const ytmp4Command: CommandDefinition = {
  name: 'ytmp4',
  category: 'Downloader',
  description: 'Download a YouTube video',
  usage: 'ytmp4 <url>',
  order: 10,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'ytmp4 <url>');
    if (!url) return missing(ctx, 'ytmp4 <url>');

    const result = await ytdlp.downloadVideo(url);
    return sendResult(ctx, result, 'YouTube Video');
  }
};

const yturldCommand: CommandDefinition = {
  name: 'yturld',
  category: 'Downloader',
  description: 'Show YouTube video details',
  usage: 'yturld <url>',
  order: 11,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'yturld <url>');
    if (!url) return missing(ctx, 'yturld <url>');

    const info = await ytdlp.getInfo(url);

    if (!info) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const caption = [
      `*${info.title || 'Video'}*`,
      `*Channel:* ${info.uploader || info.channel || 'N/A'}`,
      `*Duration:* ${formatDuration(info.duration)}`,
      `*Views:* ${info.view_count ?? 'N/A'}`,
      `*Uploaded:* ${info.upload_date || 'N/A'}`,
      info.webpage_url || url
    ].join('\n');

    if (info.thumbnail) {
      try {
        return await ctx.sock.sendMessage(
          ctx.sender,
          { image: { url: info.thumbnail }, caption },
          { quoted: ctx.msg }
        );
      } catch (err) {
        // Fall back to text below.
      }
    }

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, caption);
  }
};

const soundcloudCommand: CommandDefinition = {
  name: 'soundcloud',
  category: 'Downloader',
  description: 'Download audio from SoundCloud',
  usage: 'soundcloud <url>',
  order: 12,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'soundcloud <url>');
    if (!url) return missing(ctx, 'soundcloud <url>');

    const result = await ytdlp.downloadAudio(url);
    return sendResult(ctx, result, 'SoundCloud Audio');
  }
};

function genericCommand(
  name: string,
  description: string,
  order: number
): CommandDefinition {
  return {
    name,
    category: 'Downloader',
    description,
    usage: `${name} <url>`,
    order,
    handler: async (ctx) => {
      const url = readUrl(ctx, `${name} <url>`);
      if (!url) return missing(ctx, `${name} <url>`);

      const result = await ytdlp.downloadMedia(url);
      return sendResult(ctx, result, description);
    }
  };
}

const twitterCommand = genericCommand('twitter', 'Download from Twitter/X', 13);
const pinterestCommand = genericCommand('pinterest', 'Download from Pinterest', 14);
const threadsCommand = genericCommand('threads', 'Download from Threads', 15);
const capcutCommand = genericCommand('capcut', 'Download from CapCut', 16);
const gdriveCommand = genericCommand('gdrive', 'Download a Google Drive file', 17);

const spotifyCommand: CommandDefinition = {
  name: 'spotify',
  category: 'Downloader',
  description: 'Download a Spotify track',
  usage: 'spotify <track url>',
  order: 18,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'spotify <track url>');
    if (!url) return missing(ctx, 'spotify <track url>');

    const oembed = await getJson(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`
    );
    const title = oembed.success ? (oembed.data as any)?.title : null;

    if (!title) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const result = await musicDownloader.downloadMusic(title);

    if (!result.success) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    return ctx.sock.sendMessage(
      ctx.sender,
      {
        audio: result.buffer,
        mimetype: 'audio/mpeg',
        fileName: 'spotify.mp3',
        ptt: false
      },
      { quoted: ctx.msg }
    );
  }
};

const gitcloneCommand: CommandDefinition = {
  name: 'gitclone',
  category: 'Downloader',
  description: 'Download a GitHub repository as a zip',
  usage: 'gitclone <github url>',
  order: 19,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'gitclone <github url>');
    if (!url) return missing(ctx, 'gitclone <github url>');

    const match = url.match(/github\.com\/([^/]+)\/([^/#?]+)/i);

    if (!match) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Please use a GitHub repository URL.')
      );
    }

    const owner = match[1];
    const repo = match[2].replace(/\.git$/i, '');
    const info = await getJson(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: { 'User-Agent': config.botUserAgent }
    });

    if (!info.success || !info.data) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput('I could not find that repository.'));
    }

    const branch = (info.data as any).default_branch || 'main';
    const fetchFn = (globalThis as any).fetch;

    if (!fetchFn) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    try {
      const response = await fetchFn(
        `https://codeload.github.com/${owner}/${repo}/zip/refs/heads/${branch}`
      );

      if (!response.ok) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
      }

      const buffer = Buffer.from(await response.arrayBuffer());

      if (buffer.length > 100 * 1024 * 1024) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('That repository archive is too large.')
        );
      }

      return await ctx.sock.sendMessage(
        ctx.sender,
        {
          document: buffer,
          mimetype: 'application/zip',
          fileName: `${repo}.zip`,
          caption: `*${owner}/${repo}*\nBranch: ${branch}\nSize: ${formatBytes(buffer.length)}`
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const apkCommand: CommandDefinition = {
  name: 'apk',
  category: 'Downloader',
  description: 'Download an open-source APK from F-Droid',
  usage: 'apk <app name|package>',
  order: 20,
  handler: async (ctx) => {
    const query = (ctx.fullText || '').trim();

    if (!query) return missing(ctx, 'apk <app name|package>');

    let packageName = query;

    if (!/^[a-zA-Z0-9._]+$/.test(query) || !query.includes('.')) {
      const search = await getText(
        `https://search.f-droid.org/?q=${encodeURIComponent(query)}&lang=en`
      );

      if (!search.success || !search.data) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
      }

      const matches = [...String(search.data).matchAll(/\/en\/packages\/([a-zA-Z0-9._]+)/g)]
        .map((match) => match[1]);
      const unique = [...new Set(matches)];

      if (unique.length === 0) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('I could not find that app on F-Droid.')
        );
      }

      packageName = unique[0];
    }

    const info = await getJson(`https://f-droid.org/api/v1/packages/${packageName}`);

    if (!info.success || !info.data?.packages?.length) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('I could not find that package on F-Droid.')
      );
    }

    const data = info.data as any;
    const suggested = data.suggestedVersionCode;
    const version =
      data.packages.find((entry: any) => entry.versionCode === suggested) || data.packages[0];

    const fetchFn = (globalThis as any).fetch;

    if (!fetchFn) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    try {
      const response = await fetchFn(
        `https://f-droid.org/repo/${packageName}_${version.versionCode}.apk`
      );

      if (!response.ok) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
      }

      const buffer = Buffer.from(await response.arrayBuffer());

      if (buffer.length > 100 * 1024 * 1024) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('That APK is too large.')
        );
      }

      return await ctx.sock.sendMessage(
        ctx.sender,
        {
          document: buffer,
          mimetype: 'application/vnd.android.package-archive',
          fileName: `${packageName}_${version.versionName}.apk`,
          caption: `*${packageName}*\nVersion: ${version.versionName}\nSize: ${formatBytes(buffer.length)}`
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const playCommand: CommandDefinition = {
  name: 'play',
  category: 'Downloader',
  description: 'Download a song by name or URL',
  usage: 'play <name|url>',
  order: 21,
  handler: ({ sock, msg, sender, userJid, fullText }) =>
    mediaCommands.song(sock, msg, sender, userJid, fullText)
};

const redditCommand = genericCommand('reddit', 'Download from Reddit', 22);

const fbCommand: CommandDefinition = {
  name: 'fb',
  category: 'Downloader',
  description: 'Download from Facebook',
  usage: 'fb <url>',
  order: 23,
  handler: ({ sock, msg, sender, userJid, fullText }) =>
    mediaCommands.facebook(sock, msg, sender, userJid, fullText)
};

const ytCommand: CommandDefinition = {
  name: 'yt',
  category: 'Downloader',
  description: 'Download from YouTube',
  usage: 'yt <url>',
  order: 24,
  handler: ({ sock, msg, sender, userJid, fullText }) =>
    mediaCommands.youtube(sock, msg, sender, userJid, fullText)
};

module.exports = [
  ytmp4Command,
  yturldCommand,
  soundcloudCommand,
  twitterCommand,
  pinterestCommand,
  threadsCommand,
  capcutCommand,
  gdriveCommand,
  spotifyCommand,
  gitcloneCommand,
  apkCommand,
  playCommand,
  redditCommand,
  fbCommand,
  ytCommand
];
