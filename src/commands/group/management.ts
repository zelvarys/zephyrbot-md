import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const confirmations = require('../../utils/confirmations');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const { setProfilePicture } = require('../../services/media/profilePicture');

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


const approvalCommand: CommandDefinition = {
  name: 'approval',
  category: 'Group',
  description: 'Requires admin approval before new members can join.',
  usage: 'approval <on|off>',
  adminOnly: true,
  groupOnly: true,
  order: 3,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      let current = 'UNKNOWN';

      try {
        const metadata = await ctx.sock.groupMetadata(ctx.sender);
        current = metadata?.joinApprovalMode ? 'ON' : 'OFF';
      } catch (err) {
        // Keep status unknown if metadata is unavailable.
      }

      return missing(ctx, 'approval on/off', {
        command: 'approval',
        label: 'STATUS',
        fields: { Status: current },
        description: 'Requires admin approval before new members can join.'
      });
    }

    try {
      await ctx.sock.groupJoinApprovalMode(ctx.sender, setting ? 'on' : 'off');
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not change the approval setting.');
    }
  }
};

const exitCommand: CommandDefinition = {
  name: 'exit',
  category: 'Group',
  description: 'Make the bot leave this group',
  usage: 'exit',
  ownerOnly: true,
  groupOnly: true,
  order: 8,
  handler: async (ctx) => {
    const token = confirmations.create(ctx.sender, ctx.userJid, {
      onConfirm: async ({ sock, sender }: any) => {
        try {
          await sock.groupLeave(sender);
        } catch (err) {
          await replies.plainReply(
            sock,
            ctx.msg,
            sender,
            replies.invalidInput('I could not leave this group.')
          );
        }
      }
    });

    return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
      body: '*Leave group?*\n\nThis will remove the bot from this group.',
      footer: 'This action cannot be undone.',
      confirmText: 'Leave',
      cancelText: null,
      token
    });
  }
};

const delgdescCommand: CommandDefinition = {
  name: 'delgdesc',
  category: 'Group',
  description: 'Clear the group description',
  usage: 'delgdesc',
  adminOnly: true,
  groupOnly: true,
  order: 9,
  handler: async (ctx) => {
    try {
      await ctx.sock.groupUpdateDescription(ctx.sender, '');
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not clear the group description.');
    }
  }
};

const delgppCommand: CommandDefinition = {
  name: 'delgpp',
  category: 'Group',
  description: 'Remove the group profile picture',
  usage: 'delgpp',
  adminOnly: true,
  groupOnly: true,
  order: 10,
  handler: async (ctx) => {
    try {
      await ctx.sock.removeProfilePicture(ctx.sender);
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not remove the group profile picture.');
    }
  }
};

const gcnameCommand: CommandDefinition = {
  name: 'gcname',
  category: 'Group',
  description: 'Change the group name',
  usage: 'gcname <name>',
  adminOnly: true,
  groupOnly: true,
  order: 11,
  handler: async (ctx) => {
    const name = (ctx.fullText || '').trim();

    if (!name) return missing(ctx, 'gcname <name>');

    try {
      await ctx.sock.groupUpdateSubject(ctx.sender, name);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Group name changed to *${name}*.`);
    } catch (err) {
      return failed(ctx, 'I could not change the group name.');
    }
  }
};

const gdescCommand: CommandDefinition = {
  name: 'gdesc',
  category: 'Group',
  description: 'Change the group description',
  usage: 'gdesc <text>',
  adminOnly: true,
  groupOnly: true,
  order: 12,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();

    if (!text) return missing(ctx, 'gdesc <text>');

    try {
      await ctx.sock.groupUpdateDescription(ctx.sender, text);
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not change the group description.');
    }
  }
};

const getjidsCommand: CommandDefinition = {
  name: 'getjids',
  category: 'Group',
  description: 'List participant JIDs in this group',
  usage: 'getjids',
  groupOnly: true,
  order: 13,
  handler: async (ctx) => {
    try {
      const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
      const participants = metadata?.participants || [];

      if (participants.length === 0) return failed(ctx, 'I could not read the group members.');

      const rows = participants.slice(0, 150).map((participant: any) => {
        const marker = groupHelpers.isAdmin(participant) ? '*' : '•';
        return `${marker} +${groupHelpers.jidToNumber(groupHelpers.participantJid(participant))}`;
      });

      let text = `*Group JIDs* (${participants.length})\n${rows.join('\n')}`;

      if (participants.length > 150) {
        text += `\n…and ${participants.length - 150} more.`;
      }

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return failed(ctx, 'I could not read the group members.');
    }
  }
};

const setgppCommand: CommandDefinition = {
  name: 'setgpp',
  category: 'Group',
  description: 'Set the group profile picture from a replied image',
  usage: 'setgpp (reply to an image)',
  adminOnly: true,
  groupOnly: true,
  order: 15,
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('setgpp (reply to an image)', config.prefix)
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
      await setProfilePicture(ctx.sock, ctx.sender, media.buffer);
      return undefined;
    } catch (err) {
      console.error('setgpp failed:', (err as Error).message);
      return failed(ctx, 'I could not update the group profile picture.');
    }
  }
};

const invitelinkCommand: CommandDefinition = {
  name: 'invitelink',
  category: 'Group',
  description: 'Get the group invite link',
  usage: 'invitelink',
  adminOnly: true,
  groupOnly: true,
  order: 16,
  handler: async (ctx) => {
    try {
      const code = await ctx.sock.groupInviteCode(ctx.sender);

      if (!code) return failed(ctx, 'I could not get the invite link.');

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `https://chat.whatsapp.com/${code}`
      );
    } catch (err) {
      return failed(ctx, 'I could not get the invite link.');
    }
  }
};

function lockHandler(name: string, setting: 'announcement' | 'not_announcement') {
  return async (ctx: CommandContext) => {
    try {
      await ctx.sock.groupSettingUpdate(ctx.sender, setting);
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not change the group setting.');
    }
  };
}

const lockgcCommand: CommandDefinition = {
  name: 'lockgc',
  category: 'Group',
  description: 'Only allow admins to send messages',
  usage: 'lockgc',
  adminOnly: true,
  groupOnly: true,
  order: 17,
  handler: lockHandler('lockgc', 'announcement')
};

const unlockgcCommand: CommandDefinition = {
  name: 'unlockgc',
  category: 'Group',
  description: 'Allow all members to send messages',
  usage: 'unlockgc',
  adminOnly: true,
  groupOnly: true,
  order: 18,
  handler: lockHandler('unlockgc', 'not_announcement')
};

const ephemeralCommand: CommandDefinition = {
  name: 'ephemeral',
  category: 'Group',
  description: 'Set disappearing messages',
  usage: 'ephemeral <off|24h|7d|90d>',
  adminOnly: true,
  groupOnly: true,
  order: 19,
  handler: async (ctx) => {
    const map: Record<string, number> = {
      off: 0,
      '24h': 86400,
      '7d': 604800,
      '90d': 7776000
    };
    const value = String(ctx.args[0] || '').toLowerCase();

    if (!(value in map)) return missing(ctx, 'ephemeral <off|24h|7d|90d>');

    try {
      await ctx.sock.groupToggleEphemeral(ctx.sender, map[value]);
      return undefined;
    } catch (err) {
      return failed(ctx, 'I could not change disappearing messages.');
    }
  }
};

module.exports = [
  approvalCommand,
  exitCommand,
  delgdescCommand,
  delgppCommand,
  gcnameCommand,
  gdescCommand,
  getjidsCommand,
  setgppCommand,
  invitelinkCommand,
  lockgcCommand,
  unlockgcCommand,
  ephemeralCommand
];

export {};
