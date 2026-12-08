import type { CommandContext, CommandDefinition } from '../../types/command';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec, execFile } = require('child_process');
const util = require('util');

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const botState = require('../../models/botStateModel');
const groupHelpers = require('../../utils/groupHelpers');
const registry = require('../../core/commandRegistry');
const reactions = require('../../utils/messageReactions');
const aiUsage = require('../../services/ai/aiUsage');
const { downloadQuotedMedia, extensionForMedia } = require('../../services/media/downloadHelpers');
const { setProfilePicture } = require('../../services/media/profilePicture');
const { getQuotedMessage } = require('../../utils/messageHelpers');
const deleteCmd = require('../utilityCommands/delete');

const execPromise = util.promisify(exec);
const execFilePromise = util.promisify(execFile);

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

function targetFromArgs(ctx: CommandContext, index = 0): string | null {
  return groupHelpers.resolveTargetJid(ctx.msg, ctx.args[index]);
}

function truncate(text: string, limit = 3500): string {
  const value = String(text || '').trim();
  if (value.length <= limit) return value || 'Done.';
  return `${value.slice(0, limit)}\n…output truncated.`;
}

function ownerJid(): string {
  const digits = String(config.ownerNumber || '').replace(/\D/g, '');
  return digits ? `${digits}@s.whatsapp.net` : '';
}

function flagToggle(
  name: string,
  label: string,
  flag: string,
  order: number,
  description: string
): CommandDefinition {
  return {
    name,
    category: 'Owner',
    description,
    usage: `${name} <on|off>`,
    ownerOnly: true,
    order,
    handler: async (ctx) => {
      const setting = groupHelpers.onOff(ctx.args[0]);

      if (setting === null) {
        return missing(ctx, `${name} on/off`, {
          command: name,
          label: 'STATUS',
          fields: { Status: botState.getFlag(flag) ? 'ON' : 'OFF' },
          description
        });
      }

      botState.setFlag(flag, setting);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✅ ${label} is now *${setting ? 'on' : 'off'}*.`
      );
    }
  };
}

const aibadgeCommand: CommandDefinition = {
  name: 'aibadge',
  category: 'Owner',
  description: 'Show AI usage and provider status',
  usage: 'aibadge',
  ownerOnly: true,
  order: 1,
  handler: async (ctx) => {
    const remaining = aiUsage.remaining(ctx.userJid);
    const keys = Array.isArray(config.geminiApiKeys) ? config.geminiApiKeys.length : 0;

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        '*AI badge*',
        `Daily limit: ${config.dailyAiLimit}`,
        `Remaining today: ${remaining}`,
        `API keys: ${keys}`,
        `Status: ${keys > 0 ? 'Ready' : 'No keys configured'}`
      ].join('\n')
    );
  }
};

const allgroupsCommand: CommandDefinition = {
  name: 'allgroups',
  category: 'Owner',
  description: 'List every group the bot is in',
  usage: 'allgroups',
  ownerOnly: true,
  order: 2,
  handler: async (ctx) => {
    try {
      let groups: any = global.groupData || {};

      if (typeof ctx.sock.groupFetchAllParticipating === 'function') {
        groups = (await ctx.sock.groupFetchAllParticipating()) || groups;
      }

      const entries = Object.entries(groups);

      if (entries.length === 0) return failed(ctx, 'The bot is not in any groups.');

      const rows = entries.slice(0, 80).map(([jid, group]: [string, any], index) => {
        const count = Array.isArray(group?.participants) ? group.participants.length : 0;
        return `${index + 1}. *${group?.subject || group?.name || 'Unknown'}*\n${jid} (${count} members)`;
      });

      let text = `*All groups* (${entries.length})\n\n${rows.join('\n\n')}`;

      if (entries.length > 80) text += `\n\n…and ${entries.length - 80} more.`;

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return failed(ctx, 'I could not list the groups.');
    }
  }
};

const alwaysonlineCommand = flagToggle('alwaysonline', 'Always online', 'alwaysonline', 3, 'Keeps the bot marked online.');
const autoreadCommand = flagToggle('autoread', 'Auto-read', 'autoread', 4, 'Marks incoming messages as read.');
const autorecordingCommand = flagToggle('autorecording', 'Auto-recording', 'autorecording', 5, 'Shows the recording indicator while replying.');
const autostatusCommand = flagToggle('autostatus', 'Auto-view statuses', 'autostatus', 6, 'Views new status updates.');
const autotypingCommand = flagToggle('autotyping', 'Auto-typing', 'autotyping', 7, 'Shows the typing indicator while replying.');

const banCommand: CommandDefinition = {
  name: 'ban',
  category: 'Owner',
  description: 'Ban a user from using the bot',
  usage: 'ban <number|@user>',
  ownerOnly: true,
  order: 8,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'ban <number|@user>');

    const added = botState.banUser(target);

    if (!added) return failed(ctx, 'That user is already banned.');

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Banned +${groupHelpers.jidToNumber(target)}.`
    );
  }
};

const unbanCommand: CommandDefinition = {
  name: 'unban',
  category: 'Owner',
  description: 'Unban a user',
  usage: 'unban <number|@user>',
  ownerOnly: true,
  order: 39,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'unban <number|@user>');

    const removed = botState.unbanUser(target);

    if (!removed) return failed(ctx, 'That user is not banned.');

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Unbanned +${groupHelpers.jidToNumber(target)}.`
    );
  }
};

const blockCommand: CommandDefinition = {
  name: 'block',
  category: 'Owner',
  description: 'Block a WhatsApp user',
  usage: 'block <number|@user>',
  ownerOnly: true,
  order: 9,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'block <number|@user>');

    try {
      await ctx.sock.updateBlockStatus(target, 'block');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✅ Blocked +${groupHelpers.jidToNumber(target)}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not block that user.');
    }
  }
};

const blocklistCommand: CommandDefinition = {
  name: 'blocklist',
  category: 'Owner',
  description: 'List blocked WhatsApp users',
  usage: 'blocklist',
  ownerOnly: true,
  order: 10,
  handler: async (ctx) => {
    try {
      const list = await ctx.sock.fetchBlocklist();
      const blocked = (list || []).filter(Boolean);

      if (blocked.length === 0) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no blocked users.');
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Blocked users* (${blocked.length})\n${blocked
          .map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`)
          .join('\n')}`
      );
    } catch (err) {
      return failed(ctx, 'I could not fetch the block list.');
    }
  }
};

const callinkCommand: CommandDefinition = {
  name: 'callink',
  category: 'Owner',
  description: 'Create a direct WhatsApp chat link',
  usage: 'callink [number]',
  ownerOnly: true,
  order: 13,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    const self = ctx.sock.user?.id || '';
    const digits = target
      ? groupHelpers.jidToNumber(target)
      : groupHelpers.jidToNumber(self);

    if (!digits) return missing(ctx, 'callink [number]');

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `https://wa.me/${digits}`
    );
  }
};

const chatbotdmCommand: CommandDefinition = {
  name: 'chatbotdm',
  category: 'Owner',
  description: 'Replies to private chats automatically.',
  usage: 'chatbotdm <on|off>',
  ownerOnly: true,
  order: 14,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      return missing(ctx, 'chatbotdm on/off', {
        command: 'chatbotdm',
        label: 'STATUS',
        fields: { Status: botState.isChatbotDmEnabled() ? 'ON' : 'OFF' },
        description: 'Replies to private chats automatically.'
      });
    }

    botState.setChatbotDm(setting);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Chatbot DM replies are now *${setting ? 'on' : 'off'}*.`
    );
  }
};

const delppCommand: CommandDefinition = {
  name: 'delpp',
  category: 'Owner',
  description: 'Remove the bot profile picture',
  usage: 'delpp',
  ownerOnly: true,
  order: 15,
  handler: async (ctx) => {
    const self = ctx.sock.user?.id;

    if (!self) return failed(ctx, 'I could not identify the bot account.');

    try {
      await ctx.sock.removeProfilePicture(self);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Bot profile picture removed.');
    } catch (err) {
      return failed(ctx, 'I could not remove the profile picture.');
    }
  }
};

const delCommand: CommandDefinition = {
  name: 'del',
  category: 'Owner',
  description: 'Delete a bot message',
  usage: 'del (reply to a bot message)',
  ownerOnly: true,
  order: 16,
  handler: ({ sock, msg, sender, userJid }) =>
    deleteCmd.handle(sock, msg, sender, userJid)
};

const forwardCommand: CommandDefinition = {
  name: 'forward',
  category: 'Owner',
  description: 'Forward a replied message to a chat',
  usage: 'forward <number|@user> (reply to a message)',
  ownerOnly: true,
  order: 17,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'forward <number|@user> (reply to a message)');

    const quoted = getQuotedMessage(ctx.msg);
    const info = groupHelpers.contextInfo(ctx.msg);

    if (!quoted || !info?.stanzaId) {
      return missing(ctx, 'forward <number|@user> (reply to a message)');
    }

    try {
      await ctx.sock.sendMessage(target, {
        forward: {
          key: {
            remoteJid: ctx.sender,
            fromMe: false,
            id: info.stanzaId,
            participant: info.participant
          },
          message: quoted
        },
        force: true
      });

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Message forwarded.');
    } catch (err) {
      return failed(ctx, 'I could not forward that message.');
    }
  }
};

const getprivacyCommand: CommandDefinition = {
  name: 'getprivacy',
  category: 'Owner',
  description: 'Show account privacy settings',
  usage: 'getprivacy',
  ownerOnly: true,
  order: 18,
  handler: async (ctx) => {
    try {
      const settings = await ctx.sock.fetchPrivacySettings(true);
      const rows = Object.entries(settings || {}).map(
        ([key, value]) => `• ${key}: ${value}`
      );

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        rows.length ? `*Privacy settings*\n${rows.join('\n')}` : 'No privacy settings returned.'
      );
    } catch (err) {
      return failed(ctx, 'I could not read the privacy settings.');
    }
  }
};

const installCommand: CommandDefinition = {
  name: 'install',
  category: 'Owner',
  description: 'Install an npm package',
  usage: 'install <package>',
  ownerOnly: true,
  order: 19,
  handler: async (ctx) => {
    const name = (ctx.args[0] || '').trim();

    if (!name) return missing(ctx, 'install <package>');

    if (!/^[@a-zA-Z0-9._/-]+$/.test(name)) {
      return failed(ctx, 'That package name is not valid.');
    }

    try {
      const { stdout, stderr } = await execFilePromise(
        'npm',
        ['install', name, '--no-audit', '--no-fund'],
        { timeout: 180000, maxBuffer: 2 * 1024 * 1024 }
      );

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Install ${name}*\n${truncate(`${stdout}\n${stderr}`)}`
      );
    } catch (err) {
      return failed(ctx, `I could not install that package.\n${truncate((err as Error).message, 800)}`);
    }
  }
};

const mentionCommand: CommandDefinition = {
  name: 'mention',
  category: 'Owner',
  description: 'Mention a user with a message',
  usage: 'mention <number|@user> <text>',
  ownerOnly: true,
  order: 20,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'mention <number|@user> <text>');

    let text = (ctx.fullText || '').trim();

    if (ctx.args[0] && !groupHelpers.mentionedJids(ctx.msg).length) {
      text = text.slice(ctx.args[0].length).trim();
    }

    const label = `@${groupHelpers.jidToNumber(target)}`;

    return ctx.sock.sendMessage(
      ctx.sender,
      {
        text: text ? `${label} ${text}` : label,
        mentions: [target]
      },
      { quoted: ctx.msg }
    );
  }
};

const metasecureCommand: CommandDefinition = {
  name: 'metasecure',
  category: 'Owner',
  description: 'Lock or unlock group info editing',
  usage: 'metasecure <on|off>',
  ownerOnly: true,
  groupOnly: true,
  order: 21,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      let locked = 'UNKNOWN';

      try {
        const metadata = await ctx.sock.groupMetadata(ctx.sender);
        locked = metadata?.restrict ? 'ON' : 'OFF';
      } catch (err) {
        // Keep status unknown if metadata is unavailable.
      }

      return missing(ctx, 'metasecure on/off', {
        command: 'metasecure',
        label: 'STATUS',
        fields: { Status: locked },
        description: 'Locks group info so only admins can edit it.'
      });
    }

    try {
      await ctx.sock.groupSettingUpdate(ctx.sender, setting ? 'locked' : 'unlocked');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✅ Group info editing is now ${setting ? 'admin-only' : 'open to members'}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not change the group info setting.');
    }
  }
};

const pStatusCommand: CommandDefinition = {
  name: 'p-status',
  category: 'Owner',
  description: 'Set the bot profile status',
  usage: 'p-status <text>',
  ownerOnly: true,
  order: 23,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();

    if (!text) return missing(ctx, 'p-status <text>');

    try {
      await ctx.sock.updateProfileStatus(text);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Profile status updated.');
    } catch (err) {
      return failed(ctx, 'I could not update the profile status.');
    }
  }
};

const permitCommand: CommandDefinition = {
  name: 'permit',
  category: 'Owner',
  description: 'Manage users allowed in private mode',
  usage: 'permit <add|remove|list> [number]',
  ownerOnly: true,
  order: 24,
  handler: async (ctx) => {
    const action = (ctx.args[0] || '').toLowerCase();
    const list = Array.isArray(global.permittedUsers) ? global.permittedUsers : [];

    if (!action || action === 'list') {
      if (list.length === 0) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no permitted users.');
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Permitted users*\n${list
          .map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`)
          .join('\n')}`
      );
    }

    if (!['add', 'remove', 'del', 'delete'].includes(action)) {
      return missing(ctx, 'permit <add|remove|list> [number]');
    }

    const target = targetFromArgs(ctx, 1);
    if (!target) return missing(ctx, 'permit <add|remove|list> [number]');

    if (action === 'add') {
      const added = botState.addPermitted(target);
      if (!added) return failed(ctx, 'That user is already permitted.');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✅ Permitted +${groupHelpers.jidToNumber(target)}.`
      );
    }

    const removed = botState.removePermitted(target);
    if (!removed) return failed(ctx, 'That user is not permitted.');
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Removed +${groupHelpers.jidToNumber(target)} from permitted users.`
    );
  }
};

async function getStatusJidList(sock: any): Promise<string[]> {
  const groups =
    typeof sock.groupFetchAllParticipating === 'function'
      ? await sock.groupFetchAllParticipating().catch(() => global.groupData)
      : global.groupData;

  const set = new Set<string>();

  for (const group of Object.values(groups || {})) {
    for (const participant of (group as any)?.participants || []) {
      const jid = participant?.id || participant?.jid;
      if (jid) set.add(jid);
    }
  }

  return [...set].slice(0, 5000);
}

const poststoryCommand: CommandDefinition = {
  name: 'poststory',
  category: 'Owner',
  description: 'Post a text or media status',
  usage: 'poststory <text> (or reply to media)',
  ownerOnly: true,
  order: 25,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!text && !media) return missing(ctx, 'poststory <text> (or reply to media)');

    try {
      const statusJidList = await getStatusJidList(ctx.sock);
      let content: any;

      if (media?.type === 'image') {
        content = { image: media.buffer, caption: text };
      } else if (media?.type === 'video') {
        content = { video: media.buffer, caption: text };
      } else {
        content = { text: text || ' ', backgroundColor: '#111827', font: 1 };
      }

      await ctx.sock.sendMessage('status@broadcast', content, { statusJidList });
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Status posted.');
    } catch (err) {
      return failed(ctx, 'I could not post the status.');
    }
  }
};

const reportCommand: CommandDefinition = {
  name: 'report',
  category: 'Owner',
  description: 'Send a report to the bot owner',
  usage: 'report <message>',
  order: 26,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();

    if (!text) return missing(ctx, 'report <message>');

    const owner = ownerJid();
    if (!owner) return failed(ctx, 'No owner contact is configured.');

    try {
      await ctx.sock.sendMessage(owner, {
        text: `*Report*\nFrom: +${groupHelpers.jidToNumber(ctx.userJid)}\n\n${text}`
      });

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Report sent to the owner.');
    } catch (err) {
      return failed(ctx, 'I could not send the report.');
    }
  }
};

async function saveMedia(ctx: CommandContext, folder: string, command: string): Promise<any> {
  const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

  if (!media) {
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      replies.missingInput(command, config.prefix, {
        body: 'Reply to the media you want to save.'
      })
    );
  }

  const dir = path.join(config.dataDir, folder);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const extension = extensionForMedia(media);
  const fileName = `${Date.now()}.${extension}`;
  const filePath = path.join(dir, fileName);

  fs.writeFileSync(filePath, media.buffer);

  return replies.reply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    `✅ Saved to ${folder}/${fileName}`
  );
}

const saveCommand: CommandDefinition = {
  name: 'save',
  category: 'Owner',
  description: 'Save replied media',
  usage: 'save (reply to media)',
  ownerOnly: true,
  order: 28,
  handler: (ctx) => saveMedia(ctx, 'saved', 'save')
};

const savestatusCommand: CommandDefinition = {
  name: 'savestatus',
  category: 'Owner',
  description: 'Save replied status media',
  usage: 'savestatus (reply to media)',
  ownerOnly: true,
  order: 29,
  handler: (ctx) => saveMedia(ctx, 'status', 'savestatus')
};

const selectCommand: CommandDefinition = {
  name: 'select',
  category: 'Owner',
  description: 'Pick a random group member',
  usage: 'select [@user ...]',
  groupOnly: true,
  order: 30,
  handler: async (ctx) => {
    try {
      const mentioned = groupHelpers.mentionedJids(ctx.msg);
      let pool = mentioned;

      if (pool.length === 0) {
        const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
        pool = (metadata?.participants || [])
          .map((participant: any) => groupHelpers.participantJid(participant))
          .filter(Boolean);
      }

      if (pool.length === 0) return failed(ctx, 'I could not find anyone to select.');

      const chosen = pool[Math.floor(Math.random() * pool.length)];
      const participant = groupHelpers.findParticipant(
        { participants: (global.groupData[ctx.sender] || {}).participants || [] },
        chosen
      );

      const label = participant
        ? groupHelpers.participantLabel(participant)
        : `+${groupHelpers.jidToNumber(chosen)}`;

      return ctx.sock.sendMessage(
        ctx.sender,
        { text: `🎯 Selected: ${label}`, mentions: [chosen] },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not select anyone right now.');
    }
  }
};

const setcmdCommand: CommandDefinition = {
  name: 'setcmd',
  category: 'Owner',
  description: 'Create a custom text command',
  usage: 'setcmd <name> <response>',
  ownerOnly: true,
  order: 31,
  handler: async (ctx) => {
    registry.loadAll();
    const name = (ctx.args[0] || '').toLowerCase();

    if (!name) return missing(ctx, 'setcmd <name> <response>');

    if (!/^[a-z0-9_-]{1,30}$/i.test(name)) {
      return failed(ctx, 'Use only letters, numbers, underscores, or hyphens in the name.');
    }

    if (registry.get(name)) {
      return failed(ctx, 'That name is already used by a built-in command.');
    }

    const response = (ctx.fullText || '').trim().slice(name.length).trim();

    if (!response) return missing(ctx, 'setcmd <name> <response>');

    if (response.length > 2000) {
      return failed(ctx, 'Keep the response under 2000 characters.');
    }

    botState.setCustomCommand(name, response);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Custom command *${config.prefix}${name}* created.\nPlaceholders: {args}, {user}, {command}, {prefix}`
    );
  }
};

const setemojiCommand: CommandDefinition = {
  name: 'setemoji',
  category: 'Owner',
  description: 'Set the reaction emoji for a command',
  usage: 'setemoji <command> <emoji>',
  ownerOnly: true,
  order: 32,
  handler: async (ctx) => {
    registry.loadAll();
    const name = (ctx.args[0] || '').toLowerCase();
    const emoji = ctx.args[1];

    if (!name || !emoji) return missing(ctx, 'setemoji <command> <emoji>');

    if (!registry.get(name)) return failed(ctx, 'I could not find that command.');

    const reaction = reactions.normalizeReaction(emoji);
    if (!reaction) {
      return failed(ctx, `Use only: ${reactions.ALLOWED_REACTIONS.join(' ')}`);
    }

    botState.setCommandReaction(name, reaction);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ ${config.prefix}${name} now reacts with ${reaction}.`
    );
  }
};

const setmenuimageCommand: CommandDefinition = {
  name: 'setmenuimage',
  category: 'Owner',
  description: 'Set the menu image from a replied image',
  usage: 'setmenuimage (reply to an image)',
  ownerOnly: true,
  order: 33,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('setmenuimage', config.prefix, {
          body: 'Reply to the image you want to use.'
        })
      );
    }

    if (media.type !== 'image') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('That is not an image.')
      );
    }

    try {
      const dir = path.dirname(config.botImagePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(config.botImagePath, media.buffer);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Menu image updated.');
    } catch (err) {
      return failed(ctx, 'I could not update the menu image.');
    }
  }
};

const setppCommand: CommandDefinition = {
  name: 'setpp',
  category: 'Owner',
  description: 'Set the bot profile picture from a replied image',
  usage: 'setpp (reply to an image)',
  ownerOnly: true,
  order: 34,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('setpp', config.prefix, {
          body: 'Reply to the image you want to use.'
        })
      );
    }

    if (media.type !== 'image') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('That is not an image.')
      );
    }

    const self = ctx.sock.user?.id;

    if (!self) return failed(ctx, 'I could not identify the bot account.');

    try {
      await setProfilePicture(ctx.sock, self, media.buffer);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✅ Profile picture updated.');
    } catch (err) {
      return failed(ctx, 'I could not update the profile picture.');
    }
  }
};

const setvarCommand: CommandDefinition = {
  name: 'setvar',
  category: 'Owner',
  description: 'Set a stored variable',
  usage: 'setvar <name> <value>',
  ownerOnly: true,
  order: 35,
  handler: async (ctx) => {
    const name = ctx.args[0];

    if (!name) return missing(ctx, 'setvar <name> <value>');

    const value = (ctx.fullText || '').trim().slice(name.length).trim();

    if (!value) return missing(ctx, 'setvar <name> <value>');

    botState.setVar(name, value);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Variable *${name}* set.`
    );
  }
};

const shellCommand: CommandDefinition = {
  name: 'shell',
  category: 'Owner',
  description: 'Run a shell command',
  usage: 'shell <command>',
  ownerOnly: true,
  order: 36,
  handler: async (ctx) => {
    const command = (ctx.fullText || '').trim();

    if (!command) return missing(ctx, 'shell <command>');

    try {
      const { stdout, stderr } = await execPromise(command, {
        timeout: 120000,
        maxBuffer: 1024 * 1024
      });

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Shell*\n${truncate(`${stdout}\n${stderr}`)}`
      );
    } catch (err) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Shell failed*\n${truncate((err as Error).message, 1200)}`
      );
    }
  }
};

const shutdownCommand: CommandDefinition = {
  name: 'shutdown',
  category: 'Owner',
  description: 'Save data and stop the bot',
  usage: 'shutdown',
  ownerOnly: true,
  order: 37,
  handler: async (ctx) => {
    await replies.reply(ctx.sock, ctx.msg, ctx.sender, '🛑 Saving data and shutting down...');

    try {
      botState.save();
    } catch (err) {
      // Best-effort save.
    }

    setTimeout(() => process.exit(0), 500);
  }
};

const uninstallCommand: CommandDefinition = {
  name: 'uninstall',
  category: 'Owner',
  description: 'Uninstall an npm package',
  usage: 'uninstall <package>',
  ownerOnly: true,
  order: 40,
  handler: async (ctx) => {
    const name = (ctx.args[0] || '').trim();

    if (!name) return missing(ctx, 'uninstall <package>');

    if (!/^[@a-zA-Z0-9._/-]+$/.test(name)) {
      return failed(ctx, 'That package name is not valid.');
    }

    try {
      const { stdout, stderr } = await execFilePromise(
        'npm',
        ['uninstall', name, '--no-audit', '--no-fund'],
        { timeout: 180000, maxBuffer: 2 * 1024 * 1024 }
      );

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Uninstall ${name}*\n${truncate(`${stdout}\n${stderr}`)}`
      );
    } catch (err) {
      return failed(ctx, `I could not uninstall that package.\n${truncate((err as Error).message, 800)}`);
    }
  }
};

const updateCommand: CommandDefinition = {
  name: 'update',
  category: 'Owner',
  description: 'Pull the latest code from git',
  usage: 'update',
  ownerOnly: true,
  order: 41,
  handler: async (ctx) => {
    try {
      const { stdout, stderr } = await execFilePromise('git', ['pull', '--ff-only'], {
        timeout: 120000,
        maxBuffer: 1024 * 1024
      });

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Update*\n${truncate(`${stdout}\n${stderr}`)}`
      );
    } catch (err) {
      return failed(ctx, `I could not update the code.\n${truncate((err as Error).message, 800)}`);
    }
  }
};

module.exports = [
  aibadgeCommand,
  allgroupsCommand,
  alwaysonlineCommand,
  autoreadCommand,
  autorecordingCommand,
  autostatusCommand,
  autotypingCommand,
  banCommand,
  unbanCommand,
  blockCommand,
  blocklistCommand,
  callinkCommand,
  chatbotdmCommand,
  delppCommand,
  delCommand,
  forwardCommand,
  getprivacyCommand,
  installCommand,
  mentionCommand,
  metasecureCommand,
  pStatusCommand,
  permitCommand,
  poststoryCommand,
  reportCommand,
  saveCommand,
  savestatusCommand,
  selectCommand,
  setcmdCommand,
  setemojiCommand,
  setmenuimageCommand,
  setppCommand,
  setvarCommand,
  shellCommand,
  shutdownCommand,
  uninstallCommand,
  updateCommand
];

export {};
