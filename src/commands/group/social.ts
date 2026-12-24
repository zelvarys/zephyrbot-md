import type { CommandContext, CommandDefinition } from '../../types/command';

const { generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const { convertToMp3 } = require('../../services/media/mediaProcessing');
const aiClient = require('../../services/ai/aiClient');
const aiUsage = require('../../services/ai/aiUsage');

function missing(ctx: CommandContext, usage: string, options: any = {}) {
  return replies.reply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.missingInput(usage, config.prefix, options)
  );
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function groupParticipants(ctx: CommandContext) {
  const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
  return Array.isArray(metadata?.participants) ? metadata.participants : [];
}

function quotedTarget(ctx: CommandContext) {
  const info = groupHelpers.contextInfo(ctx.msg);
  if (!info?.stanzaId || !info?.quotedMessage) return ctx.msg;

  const participant = info.participant || '';
  const fromMe = Boolean(
    participant && botIdentities(ctx).has(groupHelpers.normalizeJid(participant))
  );

  return {
    key: {
      remoteJid: ctx.sender,
      fromMe,
      id: info.stanzaId,
      ...(participant ? { participant } : {})
    },
    message: info.quotedMessage,
    ...(participant ? { participant } : {})
  };
}

async function sendTagged(ctx: CommandContext, text: string, hideTags: boolean) {
  const participants = await groupParticipants(ctx);
  const jids = participants
    .map((participant: any) => groupHelpers.participantJid(participant))
    .filter(Boolean);

  if (jids.length === 0) return failed(ctx, 'I could not read the group members.');

  const labels = jids
    .map((jid: string) => `@${groupHelpers.jidToNumber(jid)}`)
    .join(hideTags ? ' ' : '\n');

  const body = hideTags ? text : text ? `*${text}*\n\n${labels}` : labels;
  const content: Record<string, any> = { text: body, mentions: jids, raw: true };
  const quoted = hideTags && !text ? quotedTarget(ctx) : ctx.msg;

  return ctx.sock.sendMessage(ctx.sender, content, { quoted });
}

const hidetagCommand: CommandDefinition = {
  name: 'hidetag',
  category: 'Admin',
  description: 'Notify everyone without showing tags',
  usage: 'hidetag [message]',
  adminOnly: true,
  groupOnly: true,
  order: 32,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim(), true)
};

const tagadminCommand: CommandDefinition = {
  name: 'tagadmin',
  category: 'Admin',
  aliases: ['tagadmins'],
  description: 'Mention only the group admins',
  usage: 'tagadmin [message]',
  adminOnly: true,
  groupOnly: true,
  order: 33,
  handler: async (ctx) => {
    try {
      const participants = await groupParticipants(ctx);
      const admins = participants.filter((participant: any) => groupHelpers.isAdmin(participant));

      if (admins.length === 0) return failed(ctx, 'I could not find any group admins.');

      const jids = admins.map((participant: any) => groupHelpers.participantJid(participant));
      const labels = jids.map((jid: string) => `@${groupHelpers.jidToNumber(jid)}`).join('\n');
      const text = (ctx.fullText || '').trim();
      const body = text ? `*${text}*\n\n${labels}` : labels;

      return ctx.sock.sendMessage(
        ctx.sender,
        { text: body, mentions: jids, raw: true },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not tag the admins.');
    }
  }
};

const PIN_DURATIONS: Record<string, number> = {
  '24h': 86400,
  '7d': 604800,
  always: 0
};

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
      .map((value) => String(groupHelpers.normalizeJid(value) || ''))
      .filter(Boolean)
  );
}

function pinKey(ctx: CommandContext, stanzaId: string, participant?: string) {
  const participantId = groupHelpers.normalizeJid(participant || '');
  const fromMe = Boolean(participantId && botIdentities(ctx).has(participantId));

  return {
    remoteJid: ctx.sender,
    fromMe,
    id: stanzaId,
    ...(participant ? { participant } : {})
  };
}

async function sendPin(
  ctx: CommandContext,
  key: Record<string, any>,
  type: 1 | 2,
  seconds?: number
) {
  if (type === 1 && seconds === 0) {
    const message = {
      pinInChatMessage: {
        key,
        type: 1,
        senderTimestampMs: Date.now()
      },
      messageContextInfo: {
        messageAddOnDurationInSecs: 0
      }
    };
    const full = generateWAMessageFromContent(ctx.sender, message, {
      userJid: ctx.bot?.botUserId || ctx.sock?.user?.id
    });

    await ctx.sock.relayMessage(ctx.sender, full.message, {
      messageId: full.key.id,
      additionalAttributes: { edit: '2' }
    });
    return;
  }

  await ctx.sock.sendMessage(ctx.sender, {
    pin: key,
    type,
    ...(type === 1 ? { time: seconds } : {})
  });
}

const pinCommand: CommandDefinition = {
  name: 'pin',
  category: 'Admin',
  description: 'Pin the replied message',
  usage: 'pin <24h|7d|always>',
  adminOnly: true,
  botAdmin: true,
  groupOnly: true,
  order: 34,
  handler: async (ctx) => {
    const info = groupHelpers.contextInfo(ctx.msg);
    const duration = String(ctx.args[0] || '').toLowerCase();
    const seconds = PIN_DURATIONS[duration];

    if (!info?.stanzaId || seconds === undefined) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('pin <24h|7d|always>', config.prefix, {
          body: 'Choose 24h, 7d, or always, then reply to the message you want to pin.'
        })
      );
    }

    try {
      await sendPin(ctx, pinKey(ctx, info.stanzaId, info.participant), 1, seconds);
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not pin that message.');
    }
  }
};

const unpinCommand: CommandDefinition = {
  name: 'unpin',
  category: 'Admin',
  description: 'Unpin the replied message',
  usage: 'unpin (reply to a pinned message)',
  adminOnly: true,
  botAdmin: true,
  groupOnly: true,
  order: 35,
  handler: async (ctx) => {
    const info = groupHelpers.contextInfo(ctx.msg);

    if (!info?.stanzaId) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('unpin (reply to a pinned message)', config.prefix)
      );
    }

    try {
      await sendPin(ctx, pinKey(ctx, info.stanzaId, info.participant), 2);
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✓ Message unpinned.');
    } catch (err) {
      return failed(ctx, 'I could not unpin that message.');
    }
  }
};

async function listPresence(ctx: CommandContext, online: boolean) {
  try {
    const participants = await groupParticipants(ctx);
    const jids = participants
      .map((participant: any) => groupHelpers.participantJid(participant))
      .filter(Boolean);

    if (jids.length === 0) return failed(ctx, 'I could not read the group members.');

    if (typeof ctx.sock.presenceSubscribe === 'function') {
      await Promise.allSettled(jids.map((jid: string) => ctx.sock.presenceSubscribe(jid)));
      await sleep(2500);
    }

    const onlineStates = ['available', 'composing', 'recording'];
    const matches: any[] = [];

    for (const participant of participants) {
      const jid = groupHelpers.participantJid(participant);
      if (!jid) continue;

      const presence = global.presences[jid]?.lastKnownPresence;
      const isOnline = onlineStates.includes(presence);
      const isOffline = presence === 'unavailable';

      if (online ? isOnline : isOffline) matches.push(participant);
    }

    if (matches.length === 0) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput(
          online
            ? 'No online members were detected right now.'
            : 'No offline members were detected right now.'
        )
      );
    }

    const mentions = matches
      .slice(0, 60)
      .map((participant: any) => groupHelpers.participantJid(participant));

    const rows = matches.slice(0, 60).map((participant: any) => {
      const jid = groupHelpers.participantJid(participant);
      return `• @${groupHelpers.jidToNumber(jid)}`;
    });

    let text = `*${online ? 'Online' : 'Offline'} members* (${matches.length})\n\n${rows.join('\n')}`;

    if (matches.length > 60) {
      text += `\n…and ${matches.length - 60} more.`;
    }

    text += '\n\n_Presence depends on each member\'s privacy settings._';

    return ctx.sock.sendMessage(
      ctx.sender,
      { text, mentions, raw: true },
      { quoted: ctx.msg }
    );
  } catch (err) {
    return failed(ctx, 'I could not read presence right now.');
  }
}

const listofflineCommand: CommandDefinition = {
  name: 'listoffline',
  category: 'General',
  description: 'List offline group members',
  usage: 'listoffline',
  groupOnly: true,
  order: 38,
  handler: (ctx) => listPresence(ctx, false)
};

function vcardEscape(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

const historyRequestTimes = new Map<string, number>();

function timestampToSeconds(value: any): number {
  if (typeof value === 'number') return Math.floor(value);
  if (value && typeof value.toNumber === 'function') return Math.floor(value.toNumber());
  if (value && typeof value.low === 'number') return Math.floor(value.low);
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return Math.floor(numeric);
  return Math.floor(Date.now() / 1000);
}

async function hydrateGroupNames(ctx: CommandContext) {
  const sock = ctx.sock as any;
  const key = ctx.msg?.key;
  if (!sock || typeof sock.fetchMessageHistory !== 'function' || !key?.id) return;

  const lastAttempt = historyRequestTimes.get(ctx.sender) || 0;
  if (Date.now() - lastAttempt < 15000) return;
  historyRequestTimes.set(ctx.sender, Date.now());

  await new Promise<void>((resolve) => {
    let settled = false;
    let settleTimer: any = null;
    let timeout: any = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      if (settleTimer) clearTimeout(settleTimer);
      sock.ev?.off?.('messaging-history.set', onHistory);
      resolve();
    };

    const onHistory = (payload: any) => {
      if (!payload) return;
      if (payload.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND) return;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(finish, 1000);
    };

    timeout = setTimeout(finish, 4000);
    sock.ev.on('messaging-history.set', onHistory);

    Promise.resolve(
      sock.fetchMessageHistory(50, key, timestampToSeconds(ctx.msg?.messageTimestamp))
    ).catch(finish);
  });
}

const vcfgenCommand: CommandDefinition = {
  name: 'vcfgen',
  category: 'General',
  description: 'Export active group members as a vCard file',
  usage: 'vcfgen',
  groupOnly: true,
  order: 40,
  handler: async (ctx) => {
    try {
      const participants = await groupParticipants(ctx);

      if (participants.length === 0) return failed(ctx, 'I could not read the group members.');

      if (participants.some((participant: any) => !groupHelpers.contactNameFor(participant))) {
        await hydrateGroupNames(ctx);
      }

      const cards = participants
        .map((participant: any) => {
          const name = groupHelpers.contactNameFor(participant);
          if (!name) return null;
          const number = groupHelpers.participantPhone(participant);
          if (!number) return null;

          return [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `FN:${vcardEscape(name)}`,
            `TEL;TYPE=CELL:+${number}`,
            'END:VCARD'
          ].join('\r\n');
        })
        .filter(Boolean);

      if (cards.length === 0) return failed(ctx, 'I could not find any named group members.');

      const buffer = Buffer.from(cards.join('\r\n'), 'utf8');

      return ctx.sock.sendMessage(
        ctx.sender,
        {
          document: buffer,
          mimetype: 'text/vcard',
          fileName: 'group_contacts.vcf'
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not export the group contacts.');
    }
  }
};

function cleanTranscript(value: string): string {
  let text = String(value || '').replace(/\r\n?/g, '\n').trim();
  text = text.replace(/^#{1,6}\s+[^\n]*(?:\n+|$)/, '');
  text = text.replace(
    /^(?:sure,?\s*)?(?:\*\*|__)?\s*(?:here(?:'s| is)\s+)?(?:the\s+)?(?:audio\s+)?transcript(?:ion)?(?:\s+of\s+(?:the\s+)?audio)?\s*(?:\*\*|__)?\s*:?\s*/i,
    ''
  );
  return text.trim();
}

function hasNoSpeech(value: string): boolean {
  return (
    !value ||
    /^(?:i (?:could not|couldn't|cannot|can't) (?:detect|find) (?:any )?speech|there (?:is|was) no (?:audible )?speech|no (?:audible )?speech(?: was)? (?:detected|found))\b/i.test(value)
  );
}

function audioExtensionForMime(mimeType: string): string | null {
  const mime = String(mimeType || '').toLowerCase();
  if (mime.includes('mpeg') || mime.includes('mp3')) return null;
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('aac')) return 'aac';
  return 'ogg';
}

const transcribeCommand: CommandDefinition = {
  name: 'transcribe',
  category: 'General',
  description: 'Transcribe a replied audio or video message',
  usage: 'transcribe (reply)',
  order: 41,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('transcribe (reply)', config.prefix)
      );
    }

    if (media.type !== 'audio' && media.type !== 'video') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('That is not an audio or video message.')
      );
    }

    if (!aiUsage.canUse(ctx.userJid)) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput("You've reached your daily AI limit. Try again tomorrow!")
      );
    }

    try {
      let buffer = media.buffer;
      const mimeType = 'audio/mpeg';

      if (media.type === 'video') {
        buffer = await convertToMp3(media.buffer, 'mp4');
      } else {
        const audioMime = media.quoted?.audioMessage?.mimetype || 'audio/ogg';
        const extension = audioExtensionForMime(audioMime);
        if (extension) buffer = await convertToMp3(media.buffer, extension);
      }

      if (buffer.length > 20 * 1024 * 1024) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('That file is too large to transcribe.')
        );
      }

      const text = await aiClient.generateAudioText(
        buffer,
        mimeType,
        'Transcribe the speech in this audio. Return only the transcript, without commentary. If there is no speech, say "No speech detected."'
      );

      if (!text) return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());

      const transcript = cleanTranscript(text);

      if (hasNoSpeech(transcript)) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('No speech detected.')
        );
      }

      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, transcript);
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const scanurlCommand: CommandDefinition = {
  name: 'scanurl',
  category: 'General',
  description: 'Run a basic safety check on a URL',
  usage: 'scanurl <url>',
  order: 44,
  handler: async (ctx) => {
    const raw = (ctx.fullText || '').trim();

    if (!/^https?:\/\//i.test(raw)) return missing(ctx, 'scanurl <url>');

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch (err) {
      return failed(ctx, 'That URL is not valid.');
    }

    const flags: string[] = [];
    const host = parsed.hostname.toLowerCase();

    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) flags.push('Host is a raw IP address');
    if (host.includes('xn--')) flags.push('Internationalised (punycode) host');
    if (host.split('.').length > 4) flags.push('Many subdomains');
    if (raw.length > 120) flags.push('Very long URL');

    const shorteners = [
      'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd',
      'buff.ly', 'shorturl.at', 'rebrand.ly', 'cutt.ly'
    ];

    if (shorteners.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      flags.push('URL shortener');
    }

    const fetchFn = (globalThis as any).fetch;
    if (!fetchFn) return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      let response = await fetchFn(raw, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal
      });

      if (response.status === 405 || response.status === 403) {
        response = await fetchFn(raw, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal
        });
      }

      const lines = [
        `*Status:* ${response.status}`,
        `*Final URL:* ${response.url || raw}`,
        `*Content type:* ${response.headers.get('content-type') || 'Unknown'}`,
        `*Server:* ${response.headers.get('server') || 'Unknown'}`,
        '',
        flags.length > 0
          ? `*Warnings:*\n• ${flags.join('\n• ')}`
          : '*Warnings:* none obvious.'
      ];

      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, lines.join('\n'));
    } catch (err) {
      return failed(ctx, 'I could not reach that URL.');
    } finally {
      clearTimeout(timer);
    }
  }
};

module.exports = [
  hidetagCommand,
  tagadminCommand,
  pinCommand,
  unpinCommand,
  listofflineCommand,
  vcfgenCommand,
  transcribeCommand,
  scanurlCommand
];

export {};
