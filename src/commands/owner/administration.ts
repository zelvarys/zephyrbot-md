import type { CommandContext, CommandDefinition } from '../../types/command';

const { exec, execFile } = require('child_process');
const util = require('util');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const botState = require('../../models/botStateModel');
const groupHelpers = require('../../utils/groupHelpers');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const { setProfilePicture } = require('../../services/media/profilePicture');
const deleteCmd = require('../utilityCommands/delete');
const { markMessageRead } = require('../../utils/readReceipts');
const { notifyBannedUser, clearBannedNotice } = require('../../utils/bannedNotice');
const confirmations = require('../../utils/confirmations');

const execPromise = util.promisify(exec);
const execFilePromise = util.promisify(execFile);

function missing(ctx: CommandContext, usage: string | string[], options: any = {}) {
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

async function targetNumber(ctx: CommandContext, target: string): Promise<string> {
  if (String(target || '').endsWith('@lid')) {
    try {
      const pn = await ctx.sock.signalRepository?.lidMapping?.getPNForLID?.(target);
      if (pn) return groupHelpers.jidToNumber(pn);
    } catch (err) {
      // Fall back to group metadata below.
    }
  }

  if (String(ctx.sender || '').endsWith('@g.us')) {
    try {
      const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
      const participant = groupHelpers.findParticipant(metadata, target);
      const phone = groupHelpers.participantPhone(participant);
      if (phone) return phone;
    } catch (err) {
      // Fall back to the JID itself.
    }
  }

  return groupHelpers.jidToNumber(target);
}

async function groupPhoneMap(sock: any): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let groups: any = global.groupData || {};

  if (typeof sock.groupFetchAllParticipating === 'function') {
    try {
      groups = (await sock.groupFetchAllParticipating()) || groups;
    } catch (err) {
      // Fall back to cached group data.
    }
  }

  for (const group of Object.values(groups || {})) {
    for (const participant of (group as any)?.participants || []) {
      const phone = groupHelpers.jidToNumber(
        participant?.phoneNumber || participant?.phone || ''
      );
      if (!phone) continue;

      const ids = [
        participant?.id,
        participant?.jid,
        participant?.phoneNumber,
        participant?.phone,
        participant?.lid
      ].filter(Boolean);

      for (const id of ids) {
        const digits = groupHelpers.jidToNumber(id);
        if (digits) map.set(digits, phone);
      }
    }
  }

  return map;
}

async function resolveBannedNumber(
  sock: any,
  jid: string,
  phoneMap: Map<string, string>
): Promise<string> {
  const digits = groupHelpers.jidToNumber(jid);
  if (!digits) return '';

  const mapped = phoneMap.get(digits);
  if (mapped) return mapped;

  for (const candidate of [jid, `${digits}@lid`]) {
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(candidate);
      if (pn) return groupHelpers.jidToNumber(pn);
    } catch (err) {
      // Try the next identifier.
    }
  }

  return digits;
}

function truncate(text: string, limit = 3500): string {
  const value = String(text || '').trim();
  if (value.length <= limit) return value || 'Done.';
  return `${value.slice(0, limit)}\n…output truncated.`;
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
    category: 'Bot',
    description,
    usage: `${name} <on|off>`,
    ownerOnly: true,
    sudoAllowed: true,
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

      if (botState.getFlag(flag) === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ ${label} is already *${setting ? 'on' : 'off'}*.`
        );
      }

      botState.setFlag(flag, setting);

      if (flag === 'autoread' && setting) {
        await markMessageRead(ctx.sock, ctx.msg.key);
      }

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ ${label} is now *${setting ? 'on' : 'off'}*.`
      );
    }
  };
}

const allgroupsCommand: CommandDefinition = {
  name: 'allgroups',
  category: 'Bot',
  description: 'List every group the bot is in',
  usage: 'allgroups',
  ownerOnly: true,
  sudoAllowed: true,
  order: 2,
  handler: async (ctx) => {
    try {
      let groups: any = global.groupData || {};

      if (typeof ctx.sock.groupFetchAllParticipating === 'function') {
        groups = (await ctx.sock.groupFetchAllParticipating()) || groups;
      }

      const entries = Object.entries(groups);

      if (entries.length === 0) return failed(ctx, 'The bot is not in any groups.');

      const rows = entries.slice(0, 80).map(([jid, group]: [string, any]) => {
        const count = Array.isArray(group?.participants) ? group.participants.length : 0;
        return `• *${group?.subject || group?.name || 'Unknown'}*\n${jid} (${count} members)`;
      });

      let text = `*Total groups:* ${entries.length}\n\n${rows.join('\n\n')}`;

      if (entries.length > 80) text += `\n\n…and ${entries.length - 80} more.`;

      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return failed(ctx, 'I could not list the groups.');
    }
  }
};

const groupsCommand: CommandDefinition = {
  name: 'groups',
  category: 'Bot',
  description: 'List groups that have been active since the bot came online',
  usage: 'groups',
  ownerOnly: true,
  sudoAllowed: true,
  order: 2,
  handler: async (ctx) => {
    const onlineSince = Number(ctx.bot?.onlineSince || 0);
    const entries = Object.entries(global.groupData || {}).filter(([, group]: [string, any]) => {
      const lastActivity = group?.lastActivity
        ? new Date(group.lastActivity).getTime()
        : 0;
      return lastActivity >= onlineSince;
    });

    if (entries.length === 0) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        'No groups have been active since the bot came online.'
      );
    }

    const rows = entries.slice(0, 80).map(([jid, group]: [string, any]) => {
      const count = Array.isArray(group?.participants) ? group.participants.length : 0;
      return `• *${group?.subject || group?.name || 'Unknown'}*\n${jid} (${count} members)`;
    });

    let text = `*Active groups*: ${entries.length}\n\n${rows.join('\n\n')}`;

    if (entries.length > 80) text += `\n\n…and ${entries.length - 80} more.`;

    return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, text);
  }
};

const ownerstatusCommand: CommandDefinition = {
  name: 'ownerstatus',
  category: 'Bot',
  description: 'Show all owner toggle statuses',
  usage: 'ownerstatus',
  ownerOnly: true,
  sudoAllowed: true,
  order: 1,
  handler: async (ctx) => {
    const toggles: [string, boolean][] = [
      ['chatbotdm', botState.isChatbotDmEnabled()],
      ['chatbot', botState.isChatbotEnabled()],
      ['alwaysonline', botState.getFlag('alwaysonline')],
      ['autoread', botState.getFlag('autoread')],
      ['autorecording', botState.getFlag('autorecording')],
      ['autostatus', botState.getFlag('autostatus')],
      ['autotyping', botState.getFlag('autotyping')],
      ['anticall', Boolean(global.anticall)],
      ['autoreact', Boolean(global.autoreact)]
    ];

    const rows = toggles.map(([name, enabled]) => `• *${name}:* ${enabled ? 'ON' : 'OFF'}`);

    return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, rows.join('\n'));
  }
};

const alwaysonlineCommand = flagToggle('alwaysonline', 'Always online', 'alwaysonline', 3, 'Keeps the bot marked online.');
const autoreadCommand = flagToggle('autoread', 'Auto-read', 'autoread', 4, 'Marks incoming messages as read.');
const autorecordingCommand = flagToggle('autorecording', 'Auto-recording', 'autorecording', 5, 'Keeps the recording indicator active.');
const autostatusCommand = flagToggle('autostatus', 'Auto-view statuses', 'autostatus', 6, 'Views new status updates.');
const autotypingCommand = flagToggle('autotyping', 'Auto-typing', 'autotyping', 7, 'Keeps the typing indicator active.');

const banCommand: CommandDefinition = {
  name: 'ban',
  category: 'Bot',
  description: 'Ban a user from using the bot',
  usage: ['ban <number>', 'ban @mention'],
  ownerOnly: true,
  sudoAllowed: true,
  order: 8,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, ['ban <number>', 'ban @mention']);

    const number = await targetNumber(ctx, target);
    const added = botState.banUser(target);

    if (!added) {
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✗ That user is already banned.');
    }

    await notifyBannedUser(ctx.sock, target);
    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ Banned +${number}.`);
  }
};

const unbanCommand: CommandDefinition = {
  name: 'unban',
  category: 'Bot',
  description: 'Unban a user',
  usage: ['unban <number>', 'unban @mention'],
  ownerOnly: true,
  sudoAllowed: true,
  order: 39,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, ['unban <number>', 'unban @mention']);

    const number = await targetNumber(ctx, target);
    const removed = botState.unbanUser(target);

    if (!removed) {
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✗ That user is not banned.');
    }

    clearBannedNotice(target);
    clearBannedNotice(`${number}@s.whatsapp.net`);
    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ Unbanned +${number}.`);
  }
};

const banlistCommand: CommandDefinition = {
  name: 'banlist',
  category: 'Bot',
  description: 'List users who are banned from using the bot',
  usage: 'banlist',
  ownerOnly: true,
  sudoAllowed: true,
  order: 10,
  handler: async (ctx) => {
    const banned = Array.isArray(global.bannedUsers)
      ? Array.from(new Set(global.bannedUsers.filter(Boolean)))
      : [];

    if (banned.length === 0) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        '✗ There are no banned users.'
      );
    }

    const phoneMap = await groupPhoneMap(ctx.sock);
    const numbers = [
      ...new Set(
        (await Promise.all(
          banned.map((jid: string) => resolveBannedNumber(ctx.sock, jid, phoneMap))
        )).filter(Boolean)
      )
    ];

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Banned users* (${numbers.length})\n\n${numbers
        .map((number: string) => `• +${number}`)
        .join('\n')}`
    );
  }
};

const callinkCommand: CommandDefinition = {
  name: 'callink',
  category: 'Bot',
  description: 'Create a direct WhatsApp chat link',
  usage: 'callink [number]',
  ownerOnly: true,
  sudoAllowed: true,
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
  category: 'Bot',
  description: 'Replies to private chats automatically.',
  usage: 'chatbotdm <on|off>',
  ownerOnly: true,
  sudoAllowed: true,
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

    if (botState.isChatbotDmEnabled() === setting) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Chatbot DM replies are already *${setting ? 'on' : 'off'}*.`
      );
    }

    botState.setChatbotDm(setting);

    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Chatbot DM replies are now *${setting ? 'on' : 'off'}*.`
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
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✓ Bot profile picture removed.');
    } catch (err) {
      return failed(ctx, 'I could not remove the profile picture.');
    }
  }
};

const delCommand: CommandDefinition = {
  name: 'del',
  category: 'Bot',
  description: 'Delete a bot message',
  usage: 'del (reply a bot message)',
  ownerOnly: true,
  sudoAllowed: true,
  order: 16,
  handler: ({ sock, msg, sender, userJid }) =>
    deleteCmd.handle(sock, msg, sender, userJid)
};

const getprivacyCommand: CommandDefinition = {
  name: 'getprivacy',
  category: 'Bot',
  description: 'Show account privacy settings',
  usage: 'getprivacy',
  ownerOnly: true,
  sudoAllowed: true,
  order: 18,
  handler: async (ctx) => {
    try {
      const settings = await ctx.sock.fetchPrivacySettings(true);
      const rows = Object.entries(settings || {}).map(
        ([key, value]) => `• ${key}: ${value}`
      );

      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        rows.length ? `*Privacy settings*\n\n${rows.join('\n')}` : 'No privacy settings returned.'
      );
    } catch (err) {
      return failed(ctx, 'I could not read the privacy settings.');
    }
  }
};

const metasecureCommand: CommandDefinition = {
  name: 'metasecure',
  category: 'Admin',
  description: 'Lock or unlock group info editing',
  usage: 'metasecure <on|off>',
  adminOnly: true,
  botAdmin: true,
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
      const metadata = await ctx.sock.groupMetadata(ctx.sender);
      const alreadyLocked = Boolean(metadata?.restrict);

      if (alreadyLocked === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ Group info editing is already ${setting ? 'admin-only' : 'open to members'}.`
        );
      }

      await ctx.sock.groupSettingUpdate(ctx.sender, setting ? 'locked' : 'unlocked');
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Group info editing is now ${setting ? 'admin-only' : 'open to members'}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not change the group info setting.');
    }
  }
};

const pStatusCommand: CommandDefinition = {
  name: 'p-status',
  category: 'Bot',
  description: 'Set the bot profile status',
  usage: 'p-status <text>',
  ownerOnly: true,
  sudoAllowed: true,
  order: 23,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();

    if (!text) return missing(ctx, 'p-status <text>');

    try {
      await ctx.sock.updateProfileStatus(text);
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✓ Profile status updated.');
    } catch (err) {
      return failed(ctx, 'I could not update the profile status.');
    }
  }
};

const permitCommand: CommandDefinition = {
  name: 'permit',
  category: 'Bot',
  description: 'Manage users allowed in private mode',
  usage: 'permit <add|remove|list> [number]',
  ownerOnly: true,
  sudoAllowed: true,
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
        `✓ Permitted +${groupHelpers.jidToNumber(target)}.`
      );
    }

    const removed = botState.removePermitted(target);
    if (!removed) return failed(ctx, 'That user is not permitted.');
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Removed +${groupHelpers.jidToNumber(target)} from permitted users.`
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
  usage: ['poststory <text>', 'poststory (reply to media)'],
  ownerOnly: true,
  order: 25,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!text && !media) return missing(ctx, ['poststory <text>', 'poststory (reply to media)']);

    try {
      const statusJidList = await getStatusJidList(ctx.sock);
      let content: any;

      if (media?.type === 'image') {
        content = { image: media.buffer, caption: text, raw: true };
      } else if (media?.type === 'video') {
        content = { video: media.buffer, caption: text, raw: true };
      } else {
        content = { text: text || ' ', backgroundColor: '#111827', font: 1, raw: true };
      }

      await ctx.sock.sendMessage('status@broadcast', content, { statusJidList });
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✓ Status posted.');
    } catch (err) {
      return failed(ctx, 'I could not post the status.');
    }
  }
};

const selectCommand: CommandDefinition = {
  name: 'select',
  category: 'Owner',
  description: 'Show the JID of the replied member',
  usage: 'select (reply to a member)',
  ownerOnly: true,
  groupOnly: true,
  order: 30,
  handler: async (ctx) => {
    const target = groupHelpers.repliedParticipant(ctx.msg);

    if (!target) {
      return missing(ctx, 'select (reply to a member)', {
        body: 'Reply to the member whose JID you want to see.'
      });
    }

    const jid = jidNormalizedUser(target) || target;
    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ *Selected:* ${jid}.`);
  }
};

const setppCommand: CommandDefinition = {
  name: 'setpp',
  category: 'Owner',
  description: 'Set the bot profile picture from a replied image',
  usage: 'setpp (reply an image)',
  ownerOnly: true,
  order: 34,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return missing(ctx, 'setpp (reply an image)');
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
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, '✓ Profile picture updated.');
    } catch (err) {
      return failed(ctx, 'I could not update the profile picture.');
    }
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

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        truncate(`${stdout}\n${stderr}`)
      );
    } catch (err) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        truncate((err as Error).message, 1200)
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
    const token = confirmations.create(ctx.sender, ctx.userJid, {
      command: 'shutdown',
      onConfirm: async ({ sock, msg, sender }) => {
        await replies.plainReply(sock, msg, sender, '✓ Saving data and shutting down...');

        try {
          botState.save();
        } catch (err) {
          // Best-effort save.
        }

        setTimeout(() => process.exit(0), 500);
      }
    });

    return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
      body: 'Shut down the bot?',
      footer: 'The bot will stay offline until it is restarted.',
      confirmText: 'Confirm',
      cancelText: null,
      token
    });
  }
};

const updateCommand: CommandDefinition = {
  name: 'update',
  category: 'Bot',
  description: 'Pull the latest code from git',
  usage: 'update',
  ownerOnly: true,
  sudoAllowed: true,
  order: 41,
  handler: async (ctx) => {
    try {
      const { stdout, stderr } = await execFilePromise('git', ['pull', '--ff-only'], {
        timeout: 120000,
        maxBuffer: 1024 * 1024
      });

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ ${truncate(`${stdout}\n${stderr}`)}`
      );
    } catch (err) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✗ I could not update the code.\n${truncate((err as Error).message, 800)}`
      );
    }
  }
};

module.exports = [
  ownerstatusCommand,
  allgroupsCommand,
  groupsCommand,
  alwaysonlineCommand,
  autoreadCommand,
  autorecordingCommand,
  autostatusCommand,
  autotypingCommand,
  banCommand,
  unbanCommand,
  banlistCommand,
  callinkCommand,
  chatbotdmCommand,
  delppCommand,
  delCommand,
  getprivacyCommand,
  metasecureCommand,
  pStatusCommand,
  permitCommand,
  poststoryCommand,
  selectCommand,
  setppCommand,
  shellCommand,
  shutdownCommand,
  updateCommand
];

export {};
