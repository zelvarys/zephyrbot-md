import type { CommandContext, CommandDefinition } from '../../types/command';

const os = require('os');
const fs = require('fs');
const crypto = require('crypto');

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const groupSettings = require('../../models/groupSettingsModel');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const { convertToMp3 } = require('../../services/media/mediaProcessing');
const geminiClient = require('../../services/ai/geminiClient');
const aiUsage = require('../../services/ai/aiUsage');

function missing(ctx: CommandContext, usage: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

async function groupParticipants(ctx: CommandContext) {
  const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
  return Array.isArray(metadata?.participants) ? metadata.participants : [];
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

  const body = hideTags ? text : `*${text}*\n\n${labels}`;

  return ctx.sock.sendMessage(
    ctx.sender,
    { text: body, mentions: jids },
    { quoted: ctx.msg }
  );
}

const tagallCommand: CommandDefinition = {
  name: 'tagall',
  category: 'Group',
  description: 'Mention everyone in the group',
  usage: 'tagall [message]',
  adminOnly: true,
  groupOnly: true,
  order: 30,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim() || 'Attention everyone!', false)
};

const membertagCommand: CommandDefinition = {
  name: 'membertag',
  category: 'Group',
  description: 'Mention every member with a message',
  usage: 'membertag [message]',
  adminOnly: true,
  groupOnly: true,
  order: 31,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim() || 'Hello everyone!', false)
};

const hidetagCommand: CommandDefinition = {
  name: 'hidetag',
  category: 'Group',
  description: 'Notify everyone without showing tags',
  usage: 'hidetag [message]',
  adminOnly: true,
  groupOnly: true,
  order: 32,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim() || 'Attention everyone!', true)
};

const tagadminCommand: CommandDefinition = {
  name: 'tagadmin',
  category: 'Group',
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
      const text = (ctx.fullText || '').trim() || 'Attention admins!';

      return ctx.sock.sendMessage(
        ctx.sender,
        { text: `*${text}*\n\n${labels}`, mentions: jids },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not tag the admins.');
    }
  }
};

const pinCommand: CommandDefinition = {
  name: 'pin',
  category: 'Group',
  description: 'Pin the replied message',
  usage: 'pin (reply to a message)',
  adminOnly: true,
  groupOnly: true,
  order: 34,
  handler: async (ctx) => {
    const info = groupHelpers.contextInfo(ctx.msg);

    if (!info?.stanzaId) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Reply to the message you want to pin.')
      );
    }

    try {
      await ctx.sock.sendMessage(ctx.sender, {
        pin: {
          remoteJid: ctx.sender,
          fromMe: false,
          id: info.stanzaId,
          participant: info.participant
        }
      });

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '📌 Message pinned.');
    } catch (err) {
      return failed(ctx, 'I could not pin that message.');
    }
  }
};

function updateWelcomeOrGoodbye(
  ctx: CommandContext,
  key: 'welcome' | 'goodbye',
  usage: string
) {
  const raw = (ctx.fullText || '').trim();
  const current = groupSettings.get(ctx.sender)[key] || {};

  if (!raw) return missing(ctx, usage);

  const setting = groupHelpers.onOff(raw);

  if (setting === false) {
    groupSettings.update(ctx.sender, {
      [key]: { enabled: false, text: current.text || '' }
    });
    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✅ ${key} messages turned off.`);
  }

  if (setting === true) {
    groupSettings.update(ctx.sender, {
      [key]: { enabled: true, text: current.text || '' }
    });
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ ${key} messages turned on.\nUse {user}, {group}, and {count} as placeholders.`
    );
  }

  if (raw.length > 500) {
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      replies.invalidInput('Keep the message under 500 characters.')
    );
  }

  groupSettings.update(ctx.sender, {
    [key]: { enabled: true, text: raw }
  });

  return replies.reply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    `✅ ${key} message saved.\nPlaceholders: {user}, {group}, {count}`
  );
}

const setwelcomeCommand: CommandDefinition = {
  name: 'setwelcome',
  category: 'Group',
  description: 'Set the welcome message for new members',
  usage: 'setwelcome <text|on|off>',
  adminOnly: true,
  groupOnly: true,
  order: 35,
  handler: (ctx) => updateWelcomeOrGoodbye(ctx, 'welcome', 'setwelcome <text|on|off>')
};

const setgoodbyeCommand: CommandDefinition = {
  name: 'setgoodbye',
  category: 'Group',
  description: 'Set the goodbye message for leaving members',
  usage: 'setgoodbye <text|on|off>',
  adminOnly: true,
  groupOnly: true,
  order: 36,
  handler: (ctx) => updateWelcomeOrGoodbye(ctx, 'goodbye', 'setgoodbye <text|on|off>')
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
        online
          ? 'No online members were detected right now.'
          : 'No offline members were detected right now.'
      );
    }

    const mentions = matches
      .slice(0, 60)
      .map((participant: any) => groupHelpers.participantJid(participant));

    const rows = matches.slice(0, 60).map((participant: any) => {
      const jid = groupHelpers.participantJid(participant);
      return `• @${groupHelpers.jidToNumber(jid)} (${groupHelpers.participantName(participant)})`;
    });

    let text = `*${online ? 'Online' : 'Offline'} members* (${matches.length})\n${rows.join('\n')}`;

    if (matches.length > 60) {
      text += `\n…and ${matches.length - 60} more.`;
    }

    text += '\n\n_Presence depends on each member\'s privacy settings._';

    return ctx.sock.sendMessage(
      ctx.sender,
      { text, mentions },
      { quoted: ctx.msg }
    );
  } catch (err) {
    return failed(ctx, 'I could not read presence right now.');
  }
}

const listonlineCommand: CommandDefinition = {
  name: 'listonline',
  category: 'Group',
  description: 'List online group members',
  usage: 'listonline',
  groupOnly: true,
  order: 37,
  handler: (ctx) => listPresence(ctx, true)
};

const listofflineCommand: CommandDefinition = {
  name: 'listoffline',
  category: 'Group',
  description: 'List offline group members',
  usage: 'listoffline',
  groupOnly: true,
  order: 38,
  handler: (ctx) => listPresence(ctx, false)
};

const pairCommand: CommandDefinition = {
  name: 'pair',
  category: 'Group',
  description: 'Pair two group members',
  usage: 'pair [@user] [@user]',
  groupOnly: true,
  order: 39,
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
        if (participantJids.length < 2) return failed(ctx, 'I need at least two members to pair.');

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

      const firstParticipant = groupHelpers.findParticipant({ participants }, first);
      const secondParticipant = groupHelpers.findParticipant({ participants }, second);

      const firstLabel = firstParticipant
        ? groupHelpers.participantLabel(firstParticipant)
        : `+${groupHelpers.jidToNumber(first)}`;
      const secondLabel = secondParticipant
        ? groupHelpers.participantLabel(secondParticipant)
        : `+${groupHelpers.jidToNumber(second)}`;

      return ctx.sock.sendMessage(
        ctx.sender,
        {
          text: `💞 *PAIR*\n${firstLabel} + ${secondLabel}\n\nCompatibility: *${percent}%*`,
          mentions: [first, second]
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not pair anyone right now.');
    }
  }
};

function vcardEscape(value: string): string {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

const vcfgenCommand: CommandDefinition = {
  name: 'vcfgen',
  category: 'Group',
  description: 'Export group members as a vCard file',
  usage: 'vcfgen',
  groupOnly: true,
  order: 40,
  handler: async (ctx) => {
    try {
      const participants = await groupParticipants(ctx);

      if (participants.length === 0) return failed(ctx, 'I could not read the group members.');

      const cards = participants.map((participant: any) => {
        const jid = groupHelpers.participantJid(participant);
        const number = groupHelpers.jidToNumber(jid);
        const name = groupHelpers.participantName(participant);

        return [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${vcardEscape(name)}`,
          `TEL;TYPE=CELL:+${number}`,
          'END:VCARD'
        ].join('\r\n');
      });

      const buffer = Buffer.from(cards.join('\r\n'), 'utf8');

      return ctx.sock.sendMessage(
        ctx.sender,
        {
          document: buffer,
          mimetype: 'text/vcard',
          fileName: 'group_contacts.vcf',
          caption: `*Group contacts*\n${participants.length} members`
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not export the group contacts.');
    }
  }
};

const transcribeCommand: CommandDefinition = {
  name: 'transcribe',
  category: 'Group',
  description: 'Transcribe a replied audio or video message',
  usage: 'transcribe (reply to audio/video)',
  order: 41,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media || (media.type !== 'audio' && media.type !== 'video')) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Reply to an audio or video message to transcribe.')
      );
    }

    if (!aiUsage.canUse(ctx.userJid)) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        "You've reached your daily AI limit. Try again tomorrow!"
      );
    }

    try {
      let buffer = media.buffer;
      let mimeType = media.type === 'video'
        ? 'audio/mpeg'
        : media.quoted?.audioMessage?.mimetype || 'audio/ogg';

      if (media.type === 'video') {
        buffer = await convertToMp3(media.buffer, 'mp4');
      }

      if (buffer.length > 20 * 1024 * 1024) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('That file is too large to transcribe.')
        );
      }

      const text = await geminiClient.generateAudioText(
        buffer,
        mimeType,
        'Transcribe the speech in this audio. Return only the transcript, without commentary. If there is no speech, say "No speech detected."'
      );

      if (!text) return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const deviceCommand: CommandDefinition = {
  name: 'device',
  category: 'Group',
  description: 'Show bot device and runtime information',
  usage: 'device',
  order: 42,
  handler: async (ctx) => {
    let storage = 'Unknown';

    try {
      const stats = fs.statfsSync(process.cwd());
      const total = stats.blocks * stats.bsize;
      const free = stats.bfree * stats.bsize;
      storage = `${formatBytes(total - free)} / ${formatBytes(total)} used`;
    } catch (err) {
      // Storage is optional.
    }

    const memory = `${formatBytes(os.totalmem() - os.freemem())} / ${formatBytes(os.totalmem())} used`;

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `*${config.botName} device*`,
        `Host: ${os.hostname()}`,
        `Platform: ${os.platform()} ${os.arch()}`,
        `Node: ${process.version}`,
        `CPU: ${os.cpus()?.length || 'Unknown'} cores`,
        `Memory: ${memory}`,
        `Storage: ${storage}`,
        `System uptime: ${Math.floor(os.uptime() / 3600)}h`,
        `Process uptime: ${Math.floor(process.uptime() / 3600)}h ${Math.floor((process.uptime() % 3600) / 60)}m`,
        `PID: ${process.pid}`
      ].join('\n')
    );
  }
};

function emojiToCode(emoji: string): string {
  return Array.from(emoji)
    .map((character) => `u${character.codePointAt(0)!.toString(16)}`)
    .join('-');
}

async function fetchEmojiKitchen(first: string, second: string): Promise<Buffer | null> {
  const fetchFn = (globalThis as any).fetch;
  if (!fetchFn) return null;

  const firstCode = emojiToCode(first);
  const secondCode = emojiToCode(second);
  const dates = [
    '20201001', '20201101', '20210201', '20210501', '20210801',
    '20220201', '20220501', '20221001', '20230101', '20230501',
    '20231001', '20240201', '20240501', '20241001', '20250101'
  ];

  const pairs = [
    [firstCode, secondCode],
    [secondCode, firstCode]
  ];

  for (const date of dates) {
    for (const [left, right] of pairs) {
      const url = `https://www.gstatic.com/android/keyboard/emojikitchen/${date}/${left}/${left}_${right}.png`;

      try {
        const response = await fetchFn(url);
        if (!response.ok) continue;

        const buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length > 1000) return buffer;
      } catch (err) {
        // Try the next combination.
      }
    }
  }

  return null;
}

const emojimixCommand: CommandDefinition = {
  name: 'emojimix',
  category: 'Group',
  description: 'Mix two emojis into one image',
  usage: 'emojimix <emoji1> <emoji2>',
  order: 43,
  handler: async (ctx) => {
    const first = ctx.args[0];
    const second = ctx.args[1];

    if (!first || !second) return missing(ctx, 'emojimix <emoji1> <emoji2>');

    try {
      const buffer = await fetchEmojiKitchen(first, second);

      if (!buffer) {
        return failed(ctx, 'I could not mix those emojis. Try another pair.');
      }

      return ctx.sock.sendMessage(
        ctx.sender,
        { image: buffer, caption: `${first} + ${second}` },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not mix those emojis.');
    }
  }
};

const scanurlCommand: CommandDefinition = {
  name: 'scanurl',
  category: 'Group',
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
        '*URL scan*',
        `Status: ${response.status}`,
        `Final URL: ${response.url || raw}`,
        `Content type: ${response.headers.get('content-type') || 'Unknown'}`,
        `Server: ${response.headers.get('server') || 'Unknown'}`,
        '',
        flags.length > 0
          ? `Warnings:\n• ${flags.join('\n• ')}`
          : 'Warnings: none obvious.',
        '',
        '_This is a basic check, not a full security scan._'
      ];

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, lines.join('\n'));
    } catch (err) {
      return failed(ctx, 'I could not reach that URL.');
    } finally {
      clearTimeout(timer);
    }
  }
};

module.exports = [
  tagallCommand,
  membertagCommand,
  hidetagCommand,
  tagadminCommand,
  pinCommand,
  setwelcomeCommand,
  setgoodbyeCommand,
  listonlineCommand,
  listofflineCommand,
  pairCommand,
  vcfgenCommand,
  transcribeCommand,
  deviceCommand,
  emojimixCommand,
  scanurlCommand
];

export {};
