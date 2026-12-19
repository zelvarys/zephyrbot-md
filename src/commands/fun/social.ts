import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const { convertGifToVideo } = require('../../services/media/mediaProcessing');

const execFileAsync = promisify(execFile);

function getContextInfo(msg: any): any {
  return msg?.message?.extendedTextMessage?.contextInfo || null;
}

function botIdentities(ctx: CommandContext): Set<string> {
  const values = [
    ctx.bot?.botUserId,
    ctx.bot?.botLid,
    ctx.sock?.user?.id,
    ctx.sock?.authState?.creds?.me?.id,
    ctx.sock?.authState?.creds?.me?.lid
  ];

  return new Set(
    values
      .map((value: any) => String(groupHelpers.normalizeJid(value) || ''))
      .filter(Boolean)
  );
}

function quotedTarget(ctx: CommandContext): any {
  const info = getContextInfo(ctx.msg);
  if (!info?.stanzaId || !info?.quotedMessage) return ctx.msg;

  const participant = info.participant || '';
  const fromMe = Boolean(
    participant && botIdentities(ctx).has(groupHelpers.normalizeJid(participant))
  );

  return {
    key: {
      remoteJid: info.remoteJid || ctx.msg?.key?.remoteJid || ctx.sender,
      fromMe,
      id: info.stanzaId,
      ...(participant ? { participant } : {})
    },
    message: info.quotedMessage,
    ...(participant ? { participant } : {})
  };
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.plainReply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.invalidInput(reason)
  );
}

const NEKOS_USER_AGENT = 'ZephyrBot-MD/2.1.0 (https://github.com/zelvarys/zephyrbot-md)';
const NEKOS_BASE = 'https://nekos.best/api/v2';
const MAX_GIF_BYTES = 750 * 1024;
const MAX_GIF_DOWNLOAD_BYTES = 8 * 1024 * 1024;

async function curlOutput(args: string[], options: any = {}): Promise<any> {
  return execFileAsync('curl', args, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 35000,
    ...options
  });
}

async function fetchNekosCandidates(kind: 'hug' | 'slap'): Promise<string[]> {
  try {
    const result = await curlOutput(
      [
        '-fsSL',
        '--max-time',
        '10',
        '-A',
        NEKOS_USER_AGENT,
        '-H',
        'Accept: application/json',
        `${NEKOS_BASE}/${kind}?amount=8`
      ],
      { encoding: 'utf8', timeout: 15000 }
    );
    const payload = JSON.parse(String(result.stdout || '{}'));
    if (Array.isArray(payload?.results)) {
      return payload.results
        .map((item: any) => item?.url)
        .filter((url: any) => typeof url === 'string' && /^https:\/\//.test(url));
    }
  } catch (err: any) {
    if (err?.code !== 'ENOENT') return [];
  }

  const fetchImpl: any = (globalThis as any).fetch;
  if (typeof fetchImpl !== 'function') return [];

  try {
    const response = await fetchImpl(`${NEKOS_BASE}/${kind}?amount=8`, {
      headers: { 'User-Agent': NEKOS_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return [];
    const payload: any = await response.json();
    return Array.isArray(payload?.results)
      ? payload.results
          .map((item: any) => item?.url)
          .filter((url: any) => typeof url === 'string' && /^https:\/\//.test(url))
      : [];
  } catch (err) {
    return [];
  }
}

async function fetchGifSize(url: string): Promise<number> {
  try {
    const result = await curlOutput(
      ['-fsSI', '--max-time', '8', '-A', NEKOS_USER_AGENT, url],
      { encoding: 'utf8', timeout: 10000 }
    );
    const match = String(result.stdout || '').match(/content-length:\s*(\d+)/i);
    return match ? Number(match[1]) : 0;
  } catch (err: any) {
    if (err?.code !== 'ENOENT') return 0;
  }

  const fetchImpl: any = (globalThis as any).fetch;
  if (typeof fetchImpl !== 'function') return 0;

  try {
    const response = await fetchImpl(url, {
      method: 'HEAD',
      headers: { 'User-Agent': NEKOS_USER_AGENT },
      signal: AbortSignal.timeout(8000)
    });
    const length = Number(response.headers.get('content-length') || 0);
    return response.ok && length > 0 ? length : 0;
  } catch (err) {
    return 0;
  }
}

async function downloadGif(url: string): Promise<Buffer | null> {
  try {
    const result = await curlOutput(
      [
        '-fsSL',
        '--max-time',
        '30',
        '--max-filesize',
        String(MAX_GIF_DOWNLOAD_BYTES),
        '-A',
        NEKOS_USER_AGENT,
        '-H',
        'Accept: image/gif',
        url
      ],
      { encoding: 'buffer', maxBuffer: MAX_GIF_DOWNLOAD_BYTES + 1024 * 1024 }
    );
    const gif = Buffer.isBuffer(result.stdout) ? result.stdout : Buffer.from(result.stdout);
    return gif.length > 0 && gif.length <= MAX_GIF_DOWNLOAD_BYTES ? gif : null;
  } catch (err: any) {
    if (err?.code !== 'ENOENT') return null;
  }

  const fetchImpl: any = (globalThis as any).fetch;
  if (typeof fetchImpl !== 'function') return null;

  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': NEKOS_USER_AGENT, Accept: 'image/gif' },
      signal: AbortSignal.timeout(35000)
    });
    if (!response.ok) return null;
    const gif = Buffer.from(await response.arrayBuffer());
    return gif.length > 0 && gif.length <= MAX_GIF_DOWNLOAD_BYTES ? gif : null;
  } catch (err) {
    return null;
  }
}

async function fetchSmallGif(kind: 'hug' | 'slap'): Promise<Buffer | null> {
  const candidates = await fetchNekosCandidates(kind);
  if (candidates.length === 0) return null;

  const sized = await Promise.all(
    candidates.map(async (url) => ({ url, size: await fetchGifSize(url) }))
  );
  const eligible = sized.filter((item) => item.size > 0 && item.size <= MAX_GIF_BYTES);
  const pool = (eligible.length > 0 ? eligible : sized.filter((item) => item.size > 0)).sort(
    (a, b) => a.size - b.size
  );
  const shortlist = pool.slice(0, Math.min(4, pool.length));
  const chosen =
    shortlist.length > 0
      ? shortlist[Math.floor(Math.random() * shortlist.length)]
      : { url: candidates[0], size: 0 };

  return downloadGif(chosen.url);
}

async function sendReactionGif(ctx: CommandContext, kind: 'hug' | 'slap') {
  try {
    const gif = await fetchSmallGif(kind);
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
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not ship anyone right now.');
    }
  }
};

module.exports = [hugCommand, slapCommand, shipCommand];
