import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');

const gcstatusCommand: CommandDefinition = {
  name: 'gcstatus',
  category: 'General',
  description: 'Show group information and settings',
  groupOnly: true,
  order: 32,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    let metadata;

    try {
      metadata = await sock.groupMetadata(sender);
    } catch (err) {
      metadata = global.groupData?.[sender] || null;
    }

    if (!metadata) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    const participants = metadata.participants || [];
    const admins = participants.filter(
      (participant: any) => participant.admin === 'admin' || participant.admin === 'superadmin'
    );
    const creation = metadata.creation
      ? new Date(metadata.creation * 1000).toISOString().slice(0, 10)
      : 'Unknown';

    const lines = [
      `*Name:* ${metadata.subject || 'Unknown'}`,
      `*Members:* ${participants.length}`,
      `*Admins:* ${admins.length}`,
      `*Created:* ${creation}`,
      `*Announce Only:* ${metadata.announce ? 'Yes' : 'No'}`,
      `*Locked:* ${metadata.restrict ? 'Yes' : 'No'}`,
      `*Description:* ${(metadata.desc || 'None').slice(0, 500)}`
    ];

    return replies.reply(sock, msg, sender, `*GROUP STATUS*\n${lines.join('\n')}`);
  }
};

module.exports = [gcstatusCommand];
