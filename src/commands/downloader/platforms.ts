import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const ytdlp = require('../../services/media/ytdlpRunner');
const pinterestDownloader = require('../../services/media/pinterestDownloader');
const googleDriveDownloader = require('../../services/media/googleDriveDownloader');
const musicDownloader = require('../../services/media/musicDownloader');
const { getJson, getText } = require('../../services/external/httpClient');
const confirmations = require('../../utils/confirmations');

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Unknown';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours ? `${hours}h ${minutes}m ${secs}s` : `${minutes}m ${secs}s`;
}

function formatUploadDate(value: string): string {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value || '').trim());
  if (!match) return value || 'N/A';
  return `${match[3]}/${match[2]}/${match[1]}`;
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

function resolveDownloadSize(info: any): number {
  const direct = Number(info?.filesize || info?.filesize_approx || 0);
  if (Number.isFinite(direct) && direct > 0) return direct;

  if (Array.isArray(info?.requested_formats)) {
    const total = info.requested_formats.reduce(
      (sum: number, format: any) =>
        sum + Number(format?.filesize || format?.filesize_approx || 0),
      0
    );
    if (total > 0) return total;
  }

  const duration = Number(info?.duration);
  const tbr = Number(info?.tbr);
  if (Number.isFinite(duration) && duration > 0 && Number.isFinite(tbr) && tbr > 0) {
    return Math.round((tbr * 1000 / 8) * duration);
  }

  return 0;
}

function buildSongBody(title: string, artist: string, album: string, duration: number): string {
  const lines = [`*${title}*`, ''];

  if (artist) lines.push(`*Artist:* ${artist}`);
  if (album) lines.push(`*Album:* ${album}`);
  if (Number.isFinite(duration) && duration > 0) {
    lines.push(`*Duration:* ${formatDuration(duration)}`);
    lines.push(`*Download size:* ~${formatBytes(duration * 16000)}`);
  }

  return lines.join('\n');
}

async function sendAudioResult(
  sock: any,
  msg: any,
  sender: string,
  result: any,
  fallbackTitle: string
) {
  if (!result || !result.success || !result.buffer) {
    return replies.plainReply(sock, msg, sender, replies.unavailable());
  }

  const fileName = `${String(result.title || fallbackTitle || 'audio').replace(/[^\w\s]/gi, '').trim() || 'audio'}.mp3`;

  return sock.sendMessage(
    sender,
    { audio: result.buffer, mimetype: 'audio/mpeg', fileName, ptt: false },
    { quoted: msg }
  );
}

function missing(ctx: CommandContext, usage: string | string[]) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function readUrl(ctx: CommandContext, usage: string): string | null {
  const url = (ctx.fullText || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return url;
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function metaContent(html: string, key: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const matcher = new RegExp(`(?:property|name)=["']${key}["']`, 'i');

  for (const tag of tags) {
    if (!matcher.test(tag)) continue;
    const content = tag.match(/content=["']([^"']*)["']/i);
    if (content) return decodeHtml(content[1]).trim();
  }

  return '';
}

async function sendResult(ctx: CommandContext, result: any, fallbackTitle: string, includeCaption = true) {
  if (!result || !result.success || !result.buffer) {
    return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
  }

  const title = String(result.title || fallbackTitle || '').trim();
  const type = result.format === 'mp3' ? 'audio/mpeg' : result.type || 'application/octet-stream';
  const fileName = result.fileName || (result.format === 'mp3' ? 'audio.mp3' : 'file.bin');
  const caption = includeCaption && title ? { caption: title } : {};

  if (type.startsWith('video/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { raw: true, video: result.buffer, ...caption },
      { quoted: ctx.msg }
    );
  }

  if (type.startsWith('image/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { raw: true, image: result.buffer, ...caption },
      { quoted: ctx.msg }
    );
  }

  if (type.startsWith('audio/')) {
    return ctx.sock.sendMessage(
      ctx.sender,
      { raw: true, audio: result.buffer, mimetype: type, fileName, ptt: false },
      { quoted: ctx.msg }
    );
  }

  return ctx.sock.sendMessage(
    ctx.sender,
    {
      raw: true,
      document: result.buffer,
      mimetype: type,
      fileName,
      ...caption
    },
    { quoted: ctx.msg }
  );
}

const yturldCommand: CommandDefinition = {
  name: 'yturld',
  category: 'Downloader',
  description: 'Show details for a YouTube video.',
  usage: 'yturld <url>',
  order: 11,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'yturld <url>');
    if (!url) return missing(ctx, 'yturld <url>');

    const info = await ytdlp.getInfo(url);

    if (!info) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const size = resolveDownloadSize(info);
    const caption = [
      `*${info.title || 'Video'}*`,
      '',
      `*Channel:* ${info.uploader || info.channel || 'N/A'}`,
      `*Duration:* ${formatDuration(info.duration)}`,
      ...(size > 0 ? [`*Download size:* ~${formatBytes(size)}`] : []),
      `*Uploaded:* ${formatUploadDate(info.upload_date)}`,
      info.webpage_url || url
    ].join('\n');

    const thumb = await fetchThumbnail(info.thumbnail);

    if (thumb) {
      try {
        return await ctx.sock.sendMessage(
          ctx.sender,
          { raw: true, image: thumb, caption },
          { quoted: ctx.msg }
        );
      } catch (err) {
        // Fall back to text below.
      }
    }

    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, caption);
  }
};

function genericCommand(
  name: string,
  description: string,
  order: number,
  includeCaption = true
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
      return sendResult(ctx, result, description, includeCaption);
    }
  };
}

const threadsCommand = genericCommand('threads', 'Download Threads posts and videos', 15);

const pinterestCommand: CommandDefinition = {
  name: 'pinterest',
  category: 'Downloader',
  description: 'Download images and videos from Pinterest.',
  usage: 'pinterest <url>',
  order: 14,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'pinterest <url>');
    if (!url) return missing(ctx, 'pinterest <url>');

    const pin = await pinterestDownloader.inspect(url);

    if (pin.success && pin.hasVideo) {
      const result = await ytdlp.downloadMedia(url);
      return sendResult(ctx, result, 'Pinterest Video', false);
    }

    if (pin.success && pin.imageUrl) {
      const result = await pinterestDownloader.downloadImage(pin);
      return sendResult(ctx, result, 'Pinterest Image', false);
    }

    const result = await ytdlp.downloadMedia(url);
    return sendResult(ctx, result, 'Pinterest Media', false);
  }
};

const capcutCommand = genericCommand('capcut', 'Download videos from CapCut.', 16, false);

const gdriveCommand: CommandDefinition = {
  name: 'gdrive',
  category: 'Downloader',
  description: 'Download files from Google Drive.',
  usage: 'gdrive <url>',
  order: 17,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'gdrive <url>');
    if (!url) return missing(ctx, 'gdrive <url>');

    const result = await googleDriveDownloader.download(url);

    if (!result.success) {
      if (result.invalid) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(result.error));
      }
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    return sendResult(ctx, result, 'Google Drive File', false);
  }
};

const spotifyCommand: CommandDefinition = {
  name: 'spotify',
  category: 'Downloader',
  description: 'Download audio for a Spotify track',
  usage: 'spotify <track url>',
  order: 18,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'spotify <track url>');
    if (!url) return missing(ctx, 'spotify <track url>');

    const page = await getText(url, {
      headers: { 'user-agent': 'Mozilla/5.0' }
    });

    let title = page.success && page.data ? metaContent(page.data, 'og:title') : '';
    let details = page.success && page.data ? metaContent(page.data, 'og:description') : '';
    let artist = page.success && page.data ? metaContent(page.data, 'music:musician_description') : '';
    let duration = page.success && page.data ? Number(metaContent(page.data, 'music:duration')) : 0;
    let imageUrl = page.success && page.data ? metaContent(page.data, 'og:image') : '';

    if (!title) {
      const oembed = await getJson(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`
      );

      if (oembed.success && oembed.data) {
        title = String((oembed.data as any).title || '').trim();
        imageUrl = imageUrl || String((oembed.data as any).thumbnail_url || '').trim();
      }
    }

    if (!title) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const cover = await fetchThumbnail(imageUrl);
    const detailParts = details.split('·').map((part) => part.trim()).filter(Boolean);
    const album = detailParts[1] || '';
    const body = buildSongBody(title, artist, album, duration);

    const token = confirmations.create(ctx.sender, ctx.userJid, {
      command: 'spotify',
      onConfirm: async ({ sock, msg, sender }: any) => {
        const result = await musicDownloader.downloadMusic(title);
        return sendAudioResult(sock, msg, sender, result, title);
      }
    });

    return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
      body,
      footer: 'Download this song?',
      confirmText: 'Download',
      cancelText: null,
      header: cover ? { image: cover } : undefined,
      token
    });
  }
};

const gitcloneCommand: CommandDefinition = {
  name: 'gitclone',
  category: 'Downloader',
  description: 'Download a GitHub repository as a ZIP archive.',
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
          fileName: `${repo}.zip`
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const APKPURE_HEADERS = {
  'user-agent': 'APKPure/3.20.77 (Linux; Android 13)',
  'Ual-Access-Businessid': 'projecta',
  'Ual-Access-ProjectA': '{"device_info":{"os_ver":"33"}}'
};

function collectApkApps(value: any, apps: any[] = []): any[] {
  if (!value || typeof value !== 'object') return apps;

  if (value.package_name && value.title) {
    apps.push(value);
  }

  if (Array.isArray(value)) {
    for (const item of value) collectApkApps(item, apps);
  } else {
    for (const item of Object.values(value)) collectApkApps(item, apps);
  }

  return apps;
}

async function fetchPreviewImage(url?: string): Promise<Buffer | null> {
  if (!url) return null;

  const fetchFn = (globalThis as any).fetch;
  if (!fetchFn) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetchFn(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13)' },
      signal: controller.signal
    });

    if (!response.ok) return null;

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return null;

    return buffer;
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchThumbnail(url?: string): Promise<Buffer | null> {
  const thumbnail = String(url || '').trim();
  if (!thumbnail) return null;

  const candidates = [
    thumbnail.replace(/\/vi_webp\//i, '/vi/').replace(/\.webp(?=$|\?)/i, '.jpg'),
    thumbnail
  ];

  for (const candidate of new Set(candidates)) {
    const buffer = await fetchPreviewImage(candidate);
    if (buffer) return buffer;
  }

  return null;
}

const apkCommand: CommandDefinition = {
  name: 'apk',
  category: 'Downloader',
  description: 'Download an Android app by name or package.',
  usage: 'apk <app name|package>',
  order: 20,
  handler: async (ctx) => {
    const query = (ctx.fullText || '').trim();

    if (!query) return missing(ctx, 'apk <app name|package>');

    let packageName = query.includes('.') ? query : '';
    let appTitle = query;

    if (!packageName) {
      const search = await getJson(
        `https://tapi.pureapk.com/v3/search_query_new?key=${encodeURIComponent(query)}&hl=en-US&page=1&search_type=active_search`,
        { headers: APKPURE_HEADERS, timeout: 15000 }
      );

      const apps = collectApkApps(search.success ? search.data : null);
      const unique = apps.filter(
        (app, index, list) => list.findIndex((item) => item.package_name === app.package_name) === index
      );

      if (unique.length === 0) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('I could not find that app.')
        );
      }

      packageName = unique[0].package_name;
      appTitle = unique[0].title || packageName;
    }

    const versions = await getJson(
      `https://tapi.pureapk.com/v3/get_app_his_version?package_name=${encodeURIComponent(packageName)}&hl=en`,
      { headers: APKPURE_HEADERS, timeout: 15000 }
    );

    const list = versions.success ? (versions.data as any)?.version_list : null;

    if (!Array.isArray(list) || list.length === 0) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('I could not find that package.')
      );
    }

    const latestCode = list.find((entry: any) => entry.asset?.url)?.version_code;
    const variants = list.filter(
      (entry: any) => entry.version_code === latestCode && entry.asset?.url
    );

    const chosen =
      variants.find((entry: any) => String(entry.asset.type).toUpperCase() === 'APK') ||
      variants.find((entry: any) => String(entry.asset.type).toUpperCase() === 'XAPK') ||
      variants[0];

    if (!chosen || !chosen.asset || !chosen.asset.url) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('I could not find a downloadable file for that package.')
      );
    }

    const declaredSize = Number(chosen.asset.size || 0);

    if (declaredSize > 200 * 1024 * 1024) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('That package is too large to send.')
      );
    }

    const iconUrl =
      chosen.icon?.original?.url ||
      chosen.icon?.thumbnail?.url;
    const icon = await fetchPreviewImage(iconUrl);

    const token = confirmations.create(ctx.sender, ctx.userJid, {
      command: 'apk',
      onConfirm: async ({ sock, msg, sender }: any) => {
        const fetchFn = (globalThis as any).fetch;

        if (!fetchFn) {
          return replies.plainReply(sock, msg, sender, replies.unavailable());
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120000);

        try {
          const response = await fetchFn(chosen.asset.url, {
            headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13)' },
            redirect: 'follow',
            signal: controller.signal
          });

          if (!response.ok) {
            return replies.plainReply(sock, msg, sender, replies.unavailable());
          }

          const buffer = Buffer.from(await response.arrayBuffer());

          if (buffer.length > 200 * 1024 * 1024) {
            return replies.plainReply(
              sock,
              msg,
              sender,
              replies.invalidInput('That package is too large to send.')
            );
          }

          const type = String(chosen.asset.type || 'APK').toLowerCase();
          const safeTitle = String(chosen.title || appTitle || packageName).replace(/[^\w\s.-]/g, '').trim() || packageName;

          await sock.sendMessage(
            sender,
            {
              document: buffer,
              mimetype:
                type === 'xapk'
                  ? 'application/xapk-package-archive'
                  : 'application/vnd.android.package-archive',
              fileName: `${safeTitle}_${chosen.version_name}.${type}`
            },
            { quoted: msg }
          );
        } catch (err) {
          await replies.plainReply(sock, msg, sender, replies.unavailable());
        } finally {
          clearTimeout(timer);
        }
      }
    });

    const type = String(chosen.asset.type || 'APK').toUpperCase();

    return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
      body: `*${chosen.title || appTitle}*\n\nVersion: ${chosen.version_name}\nType: ${type}\nSize: ${declaredSize ? formatBytes(declaredSize) : 'Unknown'}`,
      footer: 'Download this app?',
      confirmText: 'Download',
      cancelText: null,
      header: icon ? { image: icon } : undefined,
      token
    });
  }
};

const playCommand: CommandDefinition = {
  name: 'play',
  category: 'Downloader',
  description: 'Download a song by name or URL.',
  usage: ['play <name>', 'play <url>'],
  order: 21,
  handler: async (ctx) => {
    const query = (ctx.fullText || '').trim();

    if (!query) return missing(ctx, ['play <name>', 'play <url>']);

    try {
      const isUrl = /^https?:\/\//i.test(query);
      const info = isUrl ? await ytdlp.getInfo(query) : await ytdlp.searchInfo(query);

      if (!info) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
      }

      const title = String(info.title || query).trim();
      const artist = String(info.uploader || info.channel || info.artist || '').trim();
      const duration = Number(info.duration);
      const webpageUrl = String(info.webpage_url || '').trim();
      const downloadTarget = /^https?:\/\//i.test(webpageUrl) ? webpageUrl : query;
      const cover = await fetchThumbnail(info.thumbnail);
      const body = buildSongBody(title, artist, '', duration);

      const token = confirmations.create(ctx.sender, ctx.userJid, {
        command: 'play',
        onConfirm: async ({ sock, msg, sender }: any) => {
          const result = await musicDownloader.downloadMusic(downloadTarget);
          return sendAudioResult(sock, msg, sender, result, title);
        }
      });

      return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
        body,
        footer: 'Download this song?',
        confirmText: 'Download',
        cancelText: null,
        header: cover ? { image: cover } : undefined,
        token
      });
    } catch (err) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('I could not download that song.')
      );
    }
  }
};

const tiktokCommand: CommandDefinition = {
  name: 'tiktok',
  category: 'Downloader',
  description: 'Download videos from TikTok.',
  usage: 'tiktok <url>',
  order: 23,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'tiktok <url>');
    if (!url) return missing(ctx, 'tiktok <url>');

    const result = await ytdlp.downloadMedia(url);
    return sendResult(ctx, result, '');
  }
};

const fbCommand: CommandDefinition = {
  name: 'fb',
  category: 'Downloader',
  description: 'Download reels from Facebook',
  usage: 'fb <url>',
  order: 24,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'fb <url>');
    if (!url) return missing(ctx, 'fb <url>');

    const result = await ytdlp.downloadMedia(url);
    return sendResult(ctx, result, '');
  }
};

const ytCommand: CommandDefinition = {
  name: 'yt',
  category: 'Downloader',
  description: 'Download videos from YouTube.',
  usage: 'yt <url>',
  order: 25,
  handler: async (ctx) => {
    const url = readUrl(ctx, 'yt <url>');
    if (!url) return missing(ctx, 'yt <url>');

    const result = await ytdlp.downloadVideo(url);
    return sendResult(ctx, result, '');
  }
};

module.exports = [
  yturldCommand,
  pinterestCommand,
  threadsCommand,
  capcutCommand,
  gdriveCommand,
  spotifyCommand,
  gitcloneCommand,
  apkCommand,
  playCommand,
  tiktokCommand,
  fbCommand,
  ytCommand
];
