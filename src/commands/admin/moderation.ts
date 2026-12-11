import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const groupSettings = require('../../models/groupSettingsModel');
const permissions = require('../../core/permissions');
const moderation = require('../../services/groupModeration');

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

function settings(ctx: CommandContext): any {
  return groupSettings.get(ctx.sender);
}

function setSettings(ctx: CommandContext, patch: Record<string, any>) {
  return groupSettings.update(ctx.sender, patch);
}

function botJid(ctx: CommandContext): string {
  return groupHelpers.normalizeJid(ctx.bot?.botUserId || ctx.sock?.user?.id || '');
}

function isProtected(ctx: CommandContext, jid: string): boolean {
  const id = groupHelpers.normalizeJid(jid);
  return (
    id === botJid(ctx) ||
    permissions.isOwner(jid) ||
    permissions.isSudo(jid)
  );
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

const antibegCommand = antiToggle('antibeg', 'Anti-begging', 'antibeg', 'Stops repeated begging messages.');
const antibotCommand = antiToggle('antibot', 'Anti-bot', 'antibot', 'Removes messages that look like bot commands.');
const antideleteCommand = antiToggle('antidelete', 'Anti-delete', 'antidelete', 'Restores messages that members delete.');
const antieditCommand = antiToggle('antiedit', 'Anti-edit', 'antiedit', 'Reports messages that are edited.');
const antigameCommand = antiToggle('antigame', 'Anti-game', 'antigame', 'Removes game commands from the group.');
const antilinkCommand = antiToggle('antilink', 'Anti-link', 'antilink', 'Removes links sent by non-admin members.');
const antiscamCommand = antiToggle('antiscam', 'Anti-scam', 'antiscam', 'Removes messages that look like scams.');
const antispamCommand = antiToggle('antispam', 'Anti-spam', 'antispam', 'Removes repeated or flooding messages.');
const antistickerCommand = antiToggle('antisticker', 'Anti-sticker', 'antisticker', 'Deletes stickers sent by non-admin members.');
const antitagCommand = antiToggle('antitag', 'Anti-mass-tag', 'antitag', 'Removes messages that mention too many members.');
const antivideoCommand = antiToggle('antivideo', 'Anti-video', 'antivideo', 'Removes videos sent by non-admin members.');
const antivvCommand = antiToggle('antivv', 'Anti-view-once', 'antivv', 'Removes view-once messages.');
const antivnCommand = antiToggle('antivn', 'Anti-voice-note', 'antivn', 'Removes voice notes sent by non-admin members.');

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

    if (!action || action === 'list') {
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

    if (!action || action === 'list') {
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
  usage: 'demote <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'demote <number|@mention>');
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot demote that user.');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'demote');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Demoted ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not demote that user. Make sure I am an admin.');
    }
  }
};

const demoteallCommand: CommandDefinition = {
  name: 'demoteall',
  category: 'Admin',
  description: 'Remove admin rights from all eligible admins',
  usage: 'demoteall confirm',
  ownerOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Run /demoteall confirm to demote all eligible admins.')
      );
    }

    try {
      const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
      const targets = (metadata?.participants || [])
        .filter((participant: any) => groupHelpers.isAdmin(participant))
        .map((participant: any) => groupHelpers.participantJid(participant))
        .filter((jid: string) => jid && !isProtected(ctx, jid));

      if (targets.length === 0) return failed(ctx, 'There are no admins I can demote.');

      await ctx.sock.groupParticipantsUpdate(ctx.sender, targets, 'demote');
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Demoted ${targets.length} admin(s).`);
    } catch (err) {
      return failed(ctx, 'I could not demote the admins.');
    }
  }
};

const eventsCommand: CommandDefinition = {
  name: 'events',
  category: 'Admin',
  description: 'Sends welcome and goodbye messages.',
  usage: 'events <on|off>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      return missing(ctx, 'events on/off', {
        command: 'events',
        label: 'STATUS',
        fields: { Status: settings(ctx).events === false ? 'OFF' : 'ON' },
        description: 'Sends welcome and goodbye messages.'
      });
    }

    const current = settings(ctx).events !== false;

    if (current === setting) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Group event messages are already *${setting ? 'on' : 'off'}*.`
      );
    }

    setSettings(ctx, { events: setting });
    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Group event messages are now *${setting ? 'on' : 'off'}*.`
    );
  }
};

const hyperCommand: CommandDefinition = {
  name: 'hyper',
  category: 'Admin',
  description: 'Turns on every anti-feature for the group.',
  usage: 'hyper <on|off>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      const enabled = moderation.ANTI_FLAGS.every((flag: string) => settings(ctx)[flag] === true);
      return missing(ctx, 'hyper on/off', {
        command: 'hyper',
        label: 'STATUS',
        fields: { Status: enabled ? 'ON' : 'OFF' },
        description: 'Turns on every anti-feature for the group.'
      });
    }

    const current = settings(ctx);
    const alreadySet = setting
      ? moderation.ANTI_FLAGS.every((flag: string) => current[flag] === true)
      : moderation.ANTI_FLAGS.every((flag: string) => current[flag] === false);

    if (alreadySet) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Hyper moderation is already *${setting ? 'on' : 'off'}*.`
      );
    }

    const patch: Record<string, boolean> = { hyper: setting };

    for (const flag of moderation.ANTI_FLAGS) patch[flag] = setting;

    setSettings(ctx, patch);

    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Hyper moderation is now *${setting ? 'on' : 'off'}*.`
    );
  }
};

const kickCommand: CommandDefinition = {
  name: 'kick',
  category: 'Admin',
  description: 'Remove a member from the group',
  usage: 'kick (reply to a member)',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = groupHelpers.repliedParticipant(ctx.msg);
    if (!target) return missing(ctx, 'kick (reply to a member)');
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot kick that user.');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'remove');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Removed ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not remove that user. Make sure I am an admin.');
    }
  }
};

const kickallCommand: CommandDefinition = {
  name: 'kickall',
  category: 'Admin',
  description: 'Remove all non-protected members from the group',
  usage: 'kickall confirm',
  ownerOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    if ((ctx.args[0] || '').toLowerCase() !== 'confirm') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('Run /kickall confirm to remove all non-protected members.')
      );
    }

    try {
      const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
      const targets = (metadata?.participants || [])
        .map((participant: any) => groupHelpers.participantJid(participant))
        .filter((jid: string) => jid && !isProtected(ctx, jid));

      if (targets.length === 0) return failed(ctx, 'There are no members I can remove.');

      await ctx.sock.groupParticipantsUpdate(ctx.sender, targets, 'remove');
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Removed ${targets.length} member(s).`);
    } catch (err) {
      return failed(ctx, 'I could not remove the members.');
    }
  }
};

const muteCommand: CommandDefinition = {
  name: 'mute',
  category: 'Admin',
  description: 'Restrict group chat to admins',
  usage: 'mute',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    try {
      await ctx.sock.groupSettingUpdate(ctx.sender, 'announcement');
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'Group muted. Only admins can send messages.');
    } catch (err) {
      return failed(ctx, 'I could not mute the group.');
    }
  }
};

const unmuteCommand: CommandDefinition = {
  name: 'unmute',
  category: 'Admin',
  description: 'Allow all members to send messages',
  usage: 'unmute',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    try {
      await ctx.sock.groupSettingUpdate(ctx.sender, 'not_announcement');
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'Group unmuted. All members can send messages.');
    } catch (err) {
      return failed(ctx, 'I could not unmute the group.');
    }
  }
};

const muteuserCommand: CommandDefinition = {
  name: 'muteuser',
  category: 'Admin',
  description: 'Delete messages from a specific member',
  usage: 'muteuser <number|@mention|list>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const current = settings(ctx);
    const muted = Array.isArray(current.mutedUsers) ? [...current.mutedUsers] : [];

    const hasTarget = Boolean(ctx.args[0] || groupHelpers.repliedParticipant(ctx.msg));

    if (!hasTarget || (ctx.args[0] || '').toLowerCase() === 'list') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        muted.length
          ? `*Muted members*\n${muted
              .map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`)
              .join('\n')}`
          : 'There are no muted members.'
      );
    }

    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'muteuser <number|@mention|list>');
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot mute that user.');

    if (muted.some((jid: string) => groupHelpers.normalizeJid(jid) === groupHelpers.normalizeJid(target))) {
      return failed(ctx, 'That user is already muted.');
    }

    muted.push(target);
    setSettings(ctx, { mutedUsers: muted });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `Muted ${groupHelpers.participantLabel({ id: target })}. Their messages will be deleted.`
    );
  }
};

const unmuteuserCommand: CommandDefinition = {
  name: 'unmuteuser',
  category: 'Admin',
  description: 'Stop deleting messages from a member',
  usage: 'unmuteuser <number|@mention|list>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const current = settings(ctx);
    const muted = Array.isArray(current.mutedUsers) ? [...current.mutedUsers] : [];

    const hasTarget = Boolean(ctx.args[0] || groupHelpers.repliedParticipant(ctx.msg));

    if (!hasTarget || (ctx.args[0] || '').toLowerCase() === 'list') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        muted.length
          ? `*Muted members*\n${muted
              .map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`)
              .join('\n')}`
          : 'There are no muted members.'
      );
    }

    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'unmuteuser <number|@mention|list>');

    const next = muted.filter(
      (jid: string) => groupHelpers.normalizeJid(jid) !== groupHelpers.normalizeJid(target)
    );

    if (next.length === muted.length) return failed(ctx, 'That user is not muted.');

    setSettings(ctx, { mutedUsers: next });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `Unmuted ${groupHelpers.participantLabel({ id: target })}.`
    );
  }
};

const promoteCommand: CommandDefinition = {
  name: 'promote',
  category: 'Admin',
  description: 'Give a group member admin rights',
  usage: 'promote <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'promote <number|@mention>');

    try {
      await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'promote');
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Promoted ${groupHelpers.participantLabel({ id: target })}.`
      );
    } catch (err) {
      return failed(ctx, 'I could not promote that user. Make sure I am an admin.');
    }
  }
};

function warningsFor(ctx: CommandContext): Record<string, number> {
  const value = settings(ctx).warnings;
  return value && typeof value === 'object' ? { ...value } : {};
}

const warnCommand: CommandDefinition = {
  name: 'warn',
  category: 'Admin',
  description: 'Warn a member and remove them at three warnings',
  usage: 'warn <number|@mention> [reason]',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'warn <number|@mention> [reason]');
    if (isProtected(ctx, target)) return failed(ctx, 'I cannot warn that user.');

    const id = groupHelpers.normalizeJid(target);
    const warnings = warningsFor(ctx);
    const count = (warnings[id] || 0) + 1;
    warnings[id] = count;
    setSettings(ctx, { warnings });

    let reason = (ctx.fullText || '').trim();
    if (ctx.args[0]) reason = reason.slice(ctx.args[0].length).trim();
    const label = groupHelpers.participantLabel({ id: target });

    if (count >= 3) {
      delete warnings[id];
      setSettings(ctx, { warnings });

      try {
        await ctx.sock.groupParticipantsUpdate(ctx.sender, [target], 'remove');
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `! ${label} reached 3 warnings and was removed.`
        );
      } catch (err) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          `! ${label} reached 3 warnings, but I could not remove them.`
        );
      }
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `! Warned ${label} (${count}/3).${reason ? `\nReason: ${reason}` : ''}`
    );
  }
};

const warnresetCommand: CommandDefinition = {
  name: 'warnreset',
  category: 'Admin',
  description: 'Clear warnings for a member',
  usage: 'warnreset <number|@mention>',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const target = targetFromArgs(ctx);
    if (!target) return missing(ctx, 'warnreset <number|@mention>');

    const id = groupHelpers.normalizeJid(target);
    const warnings = warningsFor(ctx);

    if (!warnings[id]) return failed(ctx, 'That user has no warnings.');

    delete warnings[id];
    setSettings(ctx, { warnings });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Cleared warnings for ${groupHelpers.participantLabel({ id: target })}.`
    );
  }
};

const warnsCommand: CommandDefinition = {
  name: 'warns',
  category: 'Admin',
  description: 'Show warnings for a member or the group',
  usage: 'warns [number|@mention]',
  adminOnly: true,
  groupOnly: true,
  handler: async (ctx) => {
    const warnings = warningsFor(ctx);
    const target = ctx.args[0] || groupHelpers.repliedParticipant(ctx.msg)
      ? targetFromArgs(ctx)
      : null;

    if (target) {
      const id = groupHelpers.normalizeJid(target);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `${groupHelpers.participantLabel({ id: target })} has *${warnings[id] || 0}/3* warnings.`
      );
    }

    const entries = Object.entries(warnings);

    if (entries.length === 0) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no warnings in this group.');
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Warnings*\n${entries
        .map(([id, count]) => `• +${id}: ${count}/3`)
        .join('\n')}`
    );
  }
};

module.exports = [
  antibegCommand,
  antibotCommand,
  antideleteCommand,
  antieditCommand,
  antigameCommand,
  antilinkCommand,
  antiscamCommand,
  antispamCommand,
  antistickerCommand,
  antitagCommand,
  antivideoCommand,
  antivvCommand,
  antivnCommand,
  banwordCommand,
  bancountryCommand,
  demoteCommand,
  demoteallCommand,
  eventsCommand,
  hyperCommand,
  kickCommand,
  kickallCommand,
  muteCommand,
  muteuserCommand,
  promoteCommand,
  unmuteCommand,
  unmuteuserCommand,
  warnCommand,
  warnresetCommand,
  warnsCommand
];

export {};
