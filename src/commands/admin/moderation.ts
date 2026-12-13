import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const groupSettings = require('../../models/groupSettingsModel');
const permissions = require('../../core/permissions');
const confirmations = require('../../utils/confirmations');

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

function settings(ctx: CommandContext): any {
  return groupSettings.get(ctx.sender);
}

function setSettings(ctx: CommandContext, patch: Record<string, any>) {
  return groupSettings.update(ctx.sender, patch);
}

function botJid(ctx: CommandContext): string {
  return groupHelpers.normalizeJid(ctx.bot?.botUserId || ctx.sock?.user?.id || '');
}

async function loadMetadata(ctx: CommandContext) {
  try {
    return await groupHelpers.getMetadata(ctx.sock, ctx.sender);
  } catch (err) {
    return null;
  }
}

function isProtected(ctx: CommandContext, jid: string): boolean {
  const id = groupHelpers.normalizeJid(jid);
  const botIds = [
    botJid(ctx),
    groupHelpers.normalizeJid(ctx.sock?.user?.lid || ''),
    groupHelpers.normalizeJid(ctx.sock?.user?.id || '')
  ].filter(Boolean);

  return (
    botIds.includes(id) ||
    permissions.isOwner(jid) ||
    permissions.isSudo(jid)
  );
}

function mention(jid: string) {
  return `@${groupHelpers.jidToNumber(jid)}`;
}

function taggedReply(ctx: CommandContext, text: string, jid: string) {
  return ctx.sock.sendMessage(
    ctx.sender,
    { text, mentions: [jid] },
    { quoted: ctx.msg }
  );
}

function plainTaggedReply(ctx: CommandContext, text: string, jid: string) {
  return ctx.sock.sendMessage(
    ctx.sender,
    { text, mentions: [jid], raw: true },
    { quoted: ctx.msg }
  );
}

function mentionOrReplyTarget(ctx: CommandContext): string | null {
  const mentioned = groupHelpers.mentionedJids(ctx.msg);
  return mentioned[0] || groupHelpers.repliedParticipant(ctx.msg);
}

function isGroupCreator(metadata: any, userJid: string): boolean {
  const participant = groupHelpers.findParticipant(metadata, userJid);
  return participant?.admin === 'superadmin';
}

function antiToggle(
  name: string,
  label: string,
  flag: string,
  description: string
): CommandDefinition {
  return {
    name,
    category: 'Admin',
    description,
    usage: `${name} <on|off>`,
    adminOnly: true,
    groupOnly: true,
    handler: async (ctx) => {
      const setting = groupHelpers.onOff(ctx.args[0]);

      if (setting === null) {
        const current = Boolean(settings(ctx)[flag]);
        return missing(ctx, `${name} on/off`, {
          command: name,
          label: 'STATUS',
          fields: { Status: current ? 'ON' : 'OFF' },
          description
        });
      }

      if (Boolean(settings(ctx)[flag]) === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ ${label} is already *${setting ? 'on' : 'off'}*.`
        );
      }

      setSettings(ctx, { [flag]: setting });

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ ${label} is now *${setting ? 'on' : 'off'}*.`
      );
    }
  };
}

const antideleteCommand = antiToggle('antidelete', 'Anti-delete', 'antidelete', 'Restores messages that members delete.');
const antigameCommand = antiToggle('antigame', 'Anti-game', 'antigame', 'Removes game commands from the group.');
const antilinkCommand = antiToggle('antilink', 'Anti-link', 'antilink', 'Removes links sent by non-admin members.');
const antispamCommand = antiToggle('antispam', 'Anti-spam', 'antispam', 'Removes repeated or flooding messages.');
const antistickerCommand = antiToggle('antisticker', 'Anti-sticker', 'antisticker', 'Deletes stickers sent by non-admin members.');

const banwordCommand: CommandDefinition = {
  name: 'banword',
  category: 'Admin',
  description: 'Manage banned words for the group',
  usage: 'banword <add|remove|list|on|off> [word]',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const action = (ctx.args[0] || '').toLowerCase();
    const current = settings(ctx);
    const words = Array.isArray(current.bannedWords) ? [...current.bannedWords] : [];

    if (!action) {
      return missing(ctx, 'banword <add|remove|list|on|off> [word]');
    }

    if (action === 'list') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        [
          `*Banned words* (${words.length})`,
          `Status: ${current.banword ? 'on' : 'off'}`,
          words.length ? words.map((word: string) => `• ${word}`).join('\n') : 'No banned words.'
        ].join('\n')
      );
    }

    const setting = groupHelpers.onOff(action);
    if (setting !== null) {
      if (Boolean(current.banword) === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ Banned-word filter is already *${setting ? 'on' : 'off'}*.`
        );
      }

      setSettings(ctx, { banword: setting });
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Banned-word filter is now *${setting ? 'on' : 'off'}*.`
      );
    }

    if (!['add', 'remove', 'del', 'delete'].includes(action)) {
      return missing(ctx, 'banword <add|remove|list|on|off> [word]');
    }

    const raw = (ctx.fullText || '').trim();
    const word = raw.slice(action.length).trim();

    if (!word) return missing(ctx, 'banword <add|remove> <word>');
    if (word.length > 40) return failed(ctx, 'Keep banned words under 40 characters.');

    if (action === 'add') {
      if (words.some((entry: string) => entry.toLowerCase() === word.toLowerCase())) {
        return failed(ctx, 'That word is already banned.');
      }

      words.push(word);
      setSettings(ctx, { bannedWords: words, banword: true });
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Banned word added: ${word}`);
    }

    const next = words.filter((entry: string) => entry.toLowerCase() !== word.toLowerCase());

    if (next.length === words.length) return failed(ctx, 'That word is not banned.');

    setSettings(ctx, { bannedWords: next });
    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Banned word removed: ${word}`);
  }
};

const bancountryCommand: CommandDefinition = {
  name: 'bancountry',
  category: 'Admin',
  description: 'Manage banned country calling codes',
  usage: 'bancountry <add|remove|list|on|off> [code]',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const action = (ctx.args[0] || '').toLowerCase();
    const current = settings(ctx);
    const codes = Array.isArray(current.bannedCountries)
      ? [...current.bannedCountries]
      : [];

    if (!action) {
      return missing(ctx, 'bancountry <add|remove|list|on|off> [code]');
    }

    if (action === 'list') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        [
          `*Banned country codes* (${codes.length})`,
          `Status: ${current.bancountry ? 'on' : 'off'}`,
          codes.length ? codes.map((code: string) => `• +${code}`).join('\n') : 'No banned countries.'
        ].join('\n')
      );
    }

    const setting = groupHelpers.onOff(action);
    if (setting !== null) {
      if (Boolean(current.bancountry) === setting) {
        return replies.plainReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `✓ Country filter is already *${setting ? 'on' : 'off'}*.`
        );
      }

      setSettings(ctx, { bancountry: setting });
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Country filter is now *${setting ? 'on' : 'off'}*.`
      );
    }

    if (!['add', 'remove', 'del', 'delete'].includes(action)) {
      return missing(ctx, 'bancountry <add|remove|list|on|off> [code]');
    }

    const code = String(ctx.args[1] || '').replace(/\D/g, '');

    if (!code) return missing(ctx, 'bancountry <add|remove> <code>');
    if (code.length > 4) return failed(ctx, 'Use a country calling code such as 234 or 1.');

    if (action === 'add') {
      if (codes.includes(code)) return failed(ctx, 'That country code is already banned.');

      codes.push(code);
      setSettings(ctx, { bannedCountries: codes, bancountry: true });
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Banned country code: +${code}`);
    }

    const next = codes.filter((entry: string) => entry !== code);

    if (next.length === codes.length) return failed(ctx, 'That country code is not banned.');

    setSettings(ctx, { bannedCountries: next });
    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Removed country code: +${code}`);
  }
};

const demoteCommand: CommandDefinition = {
  name: 'demote',
  category: 'Admin',
  description: 'Remove admin rights from a group member',
  usage: ['demote @mention', 'demote (reply to a member)'],
  adminOnly: true,
  botAdmin: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = mentionOrReplyTarget(ctx);
    if (!target) return missing(ctx, ['demote @mention', 'demote (reply to a member)']);

    const metadata = await loadMetadata(ctx);
    if (!metadata) return failed(ctx, 'I could not read the group members.');

    const participant = groupHelpers.findParticipant(metadata, target);
    if (!participant) return failed(ctx, 'That user is not in this group.');
    if (participant.admin === 'superadmin') {
      return failed(ctx, 'I cannot demote the group creator.');
    }
    if (!groupHelpers.isAdmin(participant)) {
      return plainTaggedReply(ctx, `✗ ${mention(target)} is not an admin.`, target);
    }
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot demote that user.');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'demote');
      return taggedReply(ctx, `✓ Demoted ${mention(target)}.`, target);
    } catch (err) {
      return failed(ctx, 'I could not demote that user.');
    }
  }
};

const kickCommand: CommandDefinition = {
  name: 'kick',
  category: 'Admin',
  description: 'Remove a member from the group',
  usage: ['kick (reply to a member)', 'kick @mention'],
  adminOnly: true,
  botAdmin: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = mentionOrReplyTarget(ctx);
    if (!target) return missing(ctx, ['kick (reply to a member)', 'kick @mention']);
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot kick that user.');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'remove');
      return taggedReply(ctx, `✓ Removed ${mention(target)}.`, target);
    } catch (err) {
      return failed(ctx, 'I could not remove that user.');
    }
  }
};

const kickallCommand: CommandDefinition = {
  name: 'kickall',
  category: 'Admin',
  description: 'Remove all non-protected members from the group',
  usage: 'kickall',
  botAdmin: true,
  groupOnly: true,
  handler: async (ctx) => {
    const metadata = await loadMetadata(ctx);
    if (!metadata) return failed(ctx, 'I could not read the group members.');

    const allowed =
      permissions.isOwner(ctx.userJid) ||
      permissions.isSudo(ctx.userJid) ||
      isGroupCreator(metadata, ctx.userJid);

    if (!allowed) {
      return failed(ctx, 'Only the bot owner or this group creator can use that command.');
    }

    const targets = (metadata.participants || [])
      .filter((participant: any) => participant.admin !== 'superadmin')
      .map((participant: any) => groupHelpers.participantJid(participant))
      .filter((jid: string) => jid && !isProtected(ctx, jid));

    if (targets.length === 0) return failed(ctx, 'There are no members I can remove.');

    const token = confirmations.create(ctx.sender, ctx.userJid, {
      onConfirm: async ({ sock, msg, sender }: any) => {
        try {
          const live = await groupHelpers.getMetadata(sock, sender);
          const currentTargets = (live?.participants || [])
            .filter((participant: any) => participant.admin !== 'superadmin')
            .map((participant: any) => groupHelpers.participantJid(participant))
            .filter((jid: string) => jid && !isProtected(ctx, jid));

          if (currentTargets.length === 0) {
            await replies.plainReply(sock, msg, sender, replies.invalidInput('There are no members I can remove.'));
            return;
          }

          await sock.groupParticipantsUpdate(sender, currentTargets, 'remove');
          await replies.plainReply(
            sock,
            msg,
            sender,
            `✓ Removed ${currentTargets.length} member(s).`
          );
        } catch (err) {
          await replies.plainReply(
            sock,
            msg,
            sender,
            replies.invalidInput('I could not remove the members.')
          );
        }
      },
      onCancel: async ({ sock, msg, sender }: any) => {
        await replies.plainReply(sock, msg, sender, 'Kick all cancelled.');
      }
    });

    return confirmations.prompt(ctx.sock, ctx.msg, ctx.sender, {
      body: '*Kick all members?*\n\nThis will remove every non-protected member from this group.',
      footer: `${targets.length} member(s) will be removed.`,
      confirmText: 'Kick all',
      cancelText: 'Cancel',
      token
    });
  }
};

const promoteCommand: CommandDefinition = {
  name: 'promote',
  category: 'Admin',
  description: 'Give a group member admin rights',
  usage: ['promote @mention', 'promote (reply to a member)'],
  adminOnly: true,
  botAdmin: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = mentionOrReplyTarget(ctx);
    if (!target) return missing(ctx, ['promote @mention', 'promote (reply to a member)']);

    const metadata = await loadMetadata(ctx);
    if (!metadata) return failed(ctx, 'I could not read the group members.');

    const participant = groupHelpers.findParticipant(metadata, target);
    if (!participant) return failed(ctx, 'That user is not in this group.');
    if (groupHelpers.isAdmin(participant)) {
      return plainTaggedReply(ctx, `✓ ${mention(target)} is already an admin.`, target);
    }

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'promote');
      return plainTaggedReply(ctx, `✓ Promoted ${mention(target)}.`, target);
    } catch (err) {
      return failed(ctx, 'I could not promote that user.');
    }
  }
};

module.exports = [
  antideleteCommand,
  antigameCommand,
  antilinkCommand,
  antispamCommand,
  antistickerCommand,
  banwordCommand,
  bancountryCommand,
  demoteCommand,
  kickCommand,
  kickallCommand,
  promoteCommand
];

export {};
