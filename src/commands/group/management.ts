import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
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

async function requireTarget(ctx: CommandContext, usage: string) {
  const target = groupHelpers.resolveTargetJid(ctx.msg, ctx.fullText);
  if (!target) return null;
  return target;
}

const adduserCommand: CommandDefinition = {
  name: 'adduser',
  category: 'Group',
  description: 'Add a user to the group',
  usage: 'adduser <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  order: 1,
  handler: async (ctx) => {
    const target = await requireTarget(ctx, 'adduser <number|@mention>');
    if (!target) return missing(ctx, 'adduser <number|@mention>');

    try {
      const result = await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'add');
      const entry = Array.isArray(result) ? result[0] : null;
      const status = entry?.status;

      if (status && Number(status) >= 400) {
        return failed(ctx, 'WhatsApp could not add that user. They may need to be invited.');
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Added ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not add that user. Make sure the bot is an admin.');
    }
  }
};

const inviteCommand: CommandDefinition = {
  name: 'invite',
  category: 'Group',
  description: 'Invite a user to the group',
  usage: 'invite <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  order: 2,
  handler: async (ctx) => {
    const target = await requireTarget(ctx, 'invite <number|@mention>');
    if (!target) return missing(ctx, 'invite <number|@mention>');

    try {
      const result = await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'add');
      const entry = Array.isArray(result) ? result[0] : null;
      const status = entry?.status;

      if (status && Number(status) >= 400) {
        return failed(ctx, 'WhatsApp could not invite that user.');
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Invited ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not invite that user. Make sure the bot is an admin.');
    }
  }
};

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
      const metadata = await ctx.sock.groupMetadata(ctx.sender);
      const current = Boolean(metadata?.joinApprovalMode);

      if (current === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ Join approval is already *${setting ? 'on' : 'off'}*.`
        );
      }

      await ctx.sock.groupJoinApprovalMode(ctx.sender, setting ? 'on' : 'off');
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Join approval is now *${setting ? 'on' : 'off'}*.`
      );
    } catch (err) {
      return failed(ctx, 'I could not change the approval setting.');
    }
  }
};

const approveCommand: CommandDefinition = {
  name: 'approve',
  category: 'Group',
  description: 'Approve a pending join request',
  usage: 'approve <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  order: 4,
  handler: async (ctx) => {
    const target = await requireTarget(ctx, 'approve <number|@mention>');
    if (!target) return missing(ctx, 'approve <number|@mention>');

    try {
      const result = await ctx.sock.groupRequestParticipantsUpdate(ctx.sender, [target], 'approve');
      const entry = Array.isArray(result) ? result[0] : null;

      if (!entry) return failed(ctx, 'I could not approve that request.');

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Approved ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not approve that request.');
    }
  }
};

const viewrequestCommand: CommandDefinition = {
  name: 'viewrequest',
  category: 'Group',
  description: 'List pending join requests',
  usage: 'viewrequest',
  adminOnly: true,
  groupOnly: true,
  order: 5,
  handler: async (ctx) => {
    try {
      const list = await ctx.sock.groupRequestParticipantsList(ctx.sender);

      if (!Array.isArray(list) || list.length === 0) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no pending join requests.');
      }

      const rows = list.map((entry, index) => {
        const jid = entry.jid || Object.values(entry)[0] || 'Unknown';
        return `${index + 1}. +${groupHelpers.jidToNumber(String(jid))}`;
      });

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Pending requests*\n${rows.join('\n')}`
      );
    } catch (err) {
      return failed(ctx, 'I could not fetch the join requests.');
    }
  }
};

const creategcCommand: CommandDefinition = {
  name: 'creategc',
  category: 'Group',
  description: 'Create a new group',
  usage: 'creategc <name> @mention',
  ownerOnly: true,
  order: 6,
  handler: async (ctx) => {
    const name = (ctx.fullText || '').trim();

    if (!name) return missing(ctx, 'creategc <name> @mention');

    const participants = [
      ...groupHelpers.mentionedJids(ctx.msg),
      groupHelpers.repliedParticipant(ctx.msg)
    ].filter(Boolean);

    const unique = [...new Set(participants.map((jid) => String(jid)))];

    if (unique.length === 0) {
      return missing(ctx, 'creategc <name> @mention');
    }

    try {
      const metadata = await ctx.sock.groupCreate(name, unique);
      const groupJid = metadata?.id;

      if (!groupJid) return failed(ctx, 'I could not create the group.');

      let invite = '';
      try {
        const code = await ctx.sock.groupInviteCode(groupJid);
        if (code) invite = `\nhttps://chat.whatsapp.com/${code}`;
      } catch (err) {
        // Invite is optional.
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Created *${name}*.\n${groupJid}${invite}`
      );
    } catch (err) {
      return failed(ctx, 'I could not create the group.');
    }
  }
};

const joinCommand: CommandDefinition = {
  name: 'join',
  category: 'Group',
  description: 'Join a group from an invite link',
  usage: 'join <invite link>',
  ownerOnly: true,
  order: 7,
  handler: async (ctx) => {
    const raw = (ctx.fullText || '').trim();

    if (!raw) return missing(ctx, 'join <invite link>');

    const code = (raw.split('/').pop() || '').split('?')[0];

    try {
      const groupJid = await ctx.sock.groupAcceptInvite(code);

      if (!groupJid) return failed(ctx, 'That invite link is not valid.');

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Joined the group.\n${groupJid}`
      );
    } catch (err) {
      return failed(ctx, 'I could not join that group.');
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
    await replies.reply(ctx.sock, ctx.msg, ctx.sender, 'Leaving this group now.');
    try {
      await ctx.sock.groupLeave(ctx.sender);
    } catch (err) {
      // The bot may already have left.
    }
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
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✓ Group description cleared.');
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
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✓ Group profile picture removed.');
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
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✓ Group description updated.');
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

const gpppCommand: CommandDefinition = {
  name: 'gppp',
  category: 'Group',
  description: 'Show the group profile picture',
  usage: 'gppp',
  groupOnly: true,
  order: 14,
  handler: async (ctx) => {
    try {
      const url = await ctx.sock.profilePictureUrl(ctx.sender, 'image');

      if (!url) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'This group has no profile picture.');
      }

      return ctx.sock.sendMessage(
        ctx.sender,
        { image: { url }, caption: 'Group profile picture' },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'This group has no profile picture.');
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
        replies.missingInput('setgpp', config.prefix, {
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
      await setProfilePicture(ctx.sock, ctx.sender, media.buffer);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '✓ Group profile picture updated.');
    } catch (err) {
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

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Group invite link*\nhttps://chat.whatsapp.com/${code}`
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
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        name === 'lockgc'
          ? 'Only admins can send messages now.'
          : 'All members can send messages again.'
      );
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
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        value === 'off'
          ? '✓ Disappearing messages turned off.'
          : `✓ Disappearing messages set to *${value}*.`
      );
    } catch (err) {
      return failed(ctx, 'I could not change disappearing messages.');
    }
  }
};

module.exports = [
  adduserCommand,
  inviteCommand,
  approvalCommand,
  approveCommand,
  viewrequestCommand,
  creategcCommand,
  joinCommand,
  exitCommand,
  delgdescCommand,
  delgppCommand,
  gcnameCommand,
  gdescCommand,
  getjidsCommand,
  gpppCommand,
  setgppCommand,
  invitelinkCommand,
  lockgcCommand,
  unlockgcCommand,
  ephemeralCommand
];

export {};
