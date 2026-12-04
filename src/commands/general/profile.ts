import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getTargetJid, displayJid } = require('../../utils/targetHelpers');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');

async function fetchProfilePicture(sock: any, jid: string): Promise<string | null> {
  for (const type of ['image', 'preview']) {
    try {
      const url = await sock.profilePictureUrl(jid, type);
      if (url) return url;
    } catch (err) {
      // Try the next size before giving up.
    }
  }
  return null;
}

const getppCommand: CommandDefinition = {
  name: 'getpp',
  category: 'General',
  description: 'Get a user profile picture',
  usage: 'getpp [@user]',
  order: 33,
  handler: async ({ sock, msg, sender, userJid }: CommandContext) => {
    const target = getTargetJid(msg, userJid);
    const url = await fetchProfilePicture(sock, target);

    if (!url) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('That user does not have a profile picture available.')
      );
    }

    const caption = `*Profile Picture*\n${displayJid(target)}`;

    try {
      return await sock.sendMessage(
        sender,
        { image: { url }, caption, mentions: [target] },
        { quoted: msg }
      );
    } catch (err) {
      return replies.reply(sock, msg, sender, url);
    }
  }
};

const getpppCommand: CommandDefinition = {
  name: 'getppp',
  category: 'General',
  description: 'Get the group profile picture',
  groupOnly: true,
  order: 34,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const url = await fetchProfilePicture(sock, sender);

    if (!url) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('This group does not have a profile picture available.')
      );
    }

    const name = global.groupData?.[sender]?.name || 'Group';

    try {
      return await sock.sendMessage(
        sender,
        { image: { url }, caption: `*Group Picture*\n${name}` },
        { quoted: msg }
      );
    } catch (err) {
      return replies.reply(sock, msg, sender, url);
    }
  }
};

const vvCommand: CommandDefinition = {
  name: 'vv',
  category: 'General',
  description: 'Reveal a view-once message',
  usage: 'vv (reply to a view-once message)',
  order: 32,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const media = await downloadQuotedMedia(sock, msg);

    if (!media) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vv (reply to a view-once image or video)', config.prefix)
      );
    }

    const isViewOnce =
      media.quoted.imageMessage?.viewOnce || media.quoted.videoMessage?.viewOnce;

    if (!isViewOnce || (media.type !== 'image' && media.type !== 'video')) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('The replied message is not a view-once image or video.')
      );
    }

    const payload =
      media.type === 'video'
        ? { video: media.buffer, caption: 'View-once media' }
        : { image: media.buffer, caption: 'View-once media' };

    try {
      return await sock.sendMessage(sender, payload, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

const vvpCommand: CommandDefinition = {
  name: 'vvp',
  category: 'General',
  description: 'Reveal a view-once message in private',
  usage: 'vvp (reply to a view-once message)',
  order: 35,
  handler: async ({ sock, msg, sender, userJid, isGroup }: CommandContext) => {
    const media = await downloadQuotedMedia(sock, msg);

    if (!media) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vvp (reply to a view-once image or video)', config.prefix)
      );
    }

    const isViewOnce =
      media.quoted.imageMessage?.viewOnce || media.quoted.videoMessage?.viewOnce;

    if (!isViewOnce || (media.type !== 'image' && media.type !== 'video')) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('The replied message is not a view-once image or video.')
      );
    }

    try {
      const payload =
        media.type === 'video'
          ? { video: media.buffer, caption: 'View-once media' }
          : { image: media.buffer, caption: 'View-once media' };

      await sock.sendMessage(userJid, payload, { quoted: msg });

      if (isGroup) {
        return replies.reply(sock, msg, sender, 'Sent to your DM.');
      }

      return undefined;
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const spremCommand: CommandDefinition = {
  name: 'sprem',
  category: 'General',
  description: 'Generate a Spotify Premium card',
  order: 36,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const name = msg?.pushName || 'User';
    const now = new Date();
    const since = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
    const next = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const accountId = crypto.randomBytes(4).toString('hex').toUpperCase();

    const lines = [
      '*SPOTIFY PREMIUM*',
      `*Name:* ${name}`,
      '*Plan:* Premium Individual',
      '*Status:* Active',
      `*Member Since:* ${dateOnly(since)}`,
      `*Next Payment:* ${dateOnly(next)}`,
      `*Account ID:* ${accountId}`,
      '',
      'For fun only.'
    ];

    return replies.reply(sock, msg, sender, lines.join('\n'));
  }
};

module.exports = [getppCommand, getpppCommand, vvCommand, vvpCommand, spremCommand];
