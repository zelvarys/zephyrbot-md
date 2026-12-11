import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const groupSettings = require('../../models/groupSettingsModel');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const { convertToMp3 } = require('../../services/media/mediaProcessing');
const geminiClient = require('../../services/ai/geminiClient');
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

  return ctx.sock.sendMessage(ctx.sender, content, { quoted: ctx.msg });
}

const tagallCommand: CommandDefinition = {
  name: 'tagall',
  category: 'Group',
  description: 'Mention everyone in the group',
  usage: 'tagall [message]',
  adminOnly: true,
  groupOnly: true,
  order: 30,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim(), false)
};

const hidetagCommand: CommandDefinition = {
  name: 'hidetag',
  category: 'Group',
  description: 'Notify everyone without showing tags',
  usage: 'hidetag [message]',
  adminOnly: true,
  groupOnly: true,
  order: 32,
  handler: (ctx) => sendTagged(ctx, (ctx.fullText || '').trim(), true)
};

const tagadminCommand: CommandDefinition = {
  name: 'tagadmin',
  aliases: ['tagadmins'],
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
  always: 315360000
};

function pinKey(ctx: CommandContext, stanzaId: string, participant?: string) {
  return {
    remoteJid: ctx.sender,
    fromMe: false,
    id: stanzaId,
    participant
  };
}

const pinCommand: CommandDefinition = {
  name: 'pin',
  category: 'Group',
  description: 'Pin the replied message',
  usage: 'pin <24h|7d|always> (reply to a message)',
  adminOnly: true,
  groupOnly: true,
  order: 34,
  handler: async (ctx) => {
    const info = groupHelpers.contextInfo(ctx.msg);
    const duration = String(ctx.args[0] || '').toLowerCase();
    const seconds = PIN_DURATIONS[duration];

    if (!info?.stanzaId || !seconds) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('pin <24h|7d|always> (reply to a message)', config.prefix, {
          body: 'Choose 24h, 7d, or always, then reply to the message you want to pin.'
        })
      );
    }

    try {
      await ctx.sock.sendMessage(ctx.sender, {
        pin: pinKey(ctx, info.stanzaId, info.participant),
        type: 1,
        time: seconds
      });

      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not pin that message.');
    }
  }
};

const unpinCommand: CommandDefinition = {
  name: 'unpin',
  category: 'Group',
  description: 'Unpin the replied message',
  usage: 'unpin (reply to a pinned message)',
  adminOnly: true,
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
      await ctx.sock.sendMessage(ctx.sender, {
        pin: pinKey(ctx, info.stanzaId, info.participant),
        type: 2
      });

      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not unpin that message.');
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

  if (!raw) {
    return missing(ctx, usage, {
      label: 'STATUS',
      fields: { Status: current.enabled === true ? 'ON' : 'OFF' }
    });
  }

  const setting = groupHelpers.onOff(raw);

  if (setting === false) {
    if (current.enabled === false) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ ${key} messages are already off.`
      );
    }

    groupSettings.update(ctx.sender, {
      [key]: { enabled: false, text: current.text || '' }
    });
    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ ${key} messages turned off.`);
  }

  if (setting === true) {
    if (current.enabled === true) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ ${key} messages are already on.`
      );
    }

    groupSettings.update(ctx.sender, {
      [key]: { enabled: true, text: current.text || '' }
    });
    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ ${key} messages turned on.`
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
    `✓ ${key} message saved.`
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
  usage: 'pair [@mention] [@mention]',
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

      const firstLabel = `@${groupHelpers.jidToNumber(first)}`;
      const secondLabel = `@${groupHelpers.jidToNumber(second)}`;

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

      const cards = participants
        .map((participant: any) => {
          const number = groupHelpers.participantPhone(participant);
          if (!number) return null;
          const name = groupHelpers.contactNameFor(participant) || number;

          return [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `FN:${vcardEscape(name)}`,
            `TEL;TYPE=CELL:+${number}`,
            'END:VCARD'
          ].join('\r\n');
        })
        .filter(Boolean);

      if (cards.length === 0) return failed(ctx, 'I could not read any phone numbers.');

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

const transcribeCommand: CommandDefinition = {
  name: 'transcribe',
  category: 'Group',
  description: 'Transcribe a replied audio or video message',
  usage: 'transcribe (reply to audio/video)',
  order: 41,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('transcribe', config.prefix, {
          body: 'Reply to the audio or video message you want to transcribe.'
        })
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
  hidetagCommand,
  tagadminCommand,
  pinCommand,
  unpinCommand,
  setwelcomeCommand,
  setgoodbyeCommand,
  listonlineCommand,
  listofflineCommand,
  pairCommand,
  vcfgenCommand,
  transcribeCommand,
  scanurlCommand
];

export {};
