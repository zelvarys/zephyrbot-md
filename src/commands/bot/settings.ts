import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const botState = require('../../models/botStateModel');
const permissions = require('../../core/permissions');
const registry = require('../../core/commandRegistry');
const groupHelpers = require('../../utils/groupHelpers');
const formatter = require('../../utils/commandFormat');
const reactions = require('../../utils/messageReactions');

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

const SUDO_USAGE = [
  'sudo add <number>',
  'sudo remove <number>',
  'sudo list'
];

function sudoNumber(ctx: CommandContext): string {
  const raw = String(ctx.args[1] || '').trim();
  if (!raw || raw.startsWith('@')) return '';

  const jid = groupHelpers.phoneToJid(raw);
  return jid ? groupHelpers.normalizeJid(jid) : '';
}

const anticallCommand: CommandDefinition = {
  name: 'anticall',
  category: 'Bot',
  description: 'Automatically reject incoming calls',
  usage: 'anticall <on|off>',
  ownerOnly: true,
  sudoAllowed: true,
  order: 1,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      return missing(ctx, 'anticall on/off', {
        command: 'anticall',
        label: 'STATUS',
        fields: { Status: global.anticall ? 'ON' : 'OFF' },
        description: 'Rejects incoming calls automatically.'
      });
    }

    if (Boolean(global.anticall) === setting) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Anti-call is already *${setting ? 'on' : 'off'}*.`
      );
    }

    botState.setAnticall(setting);
    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Anti-call is now *${setting ? 'on' : 'off'}*.`
    );
  }
};

const autoreactCommand: CommandDefinition = {
  name: 'autoreact',
  category: 'Bot',
  description: 'Automatically react to incoming messages',
  usage: 'autoreact <on|off>',
  ownerOnly: true,
  sudoAllowed: true,
  order: 2,
  handler: async (ctx) => {
    const setting = groupHelpers.onOff(ctx.args[0]);

    if (setting === null) {
      return missing(ctx, 'autoreact on/off', {
        command: 'autoreact',
        label: 'STATUS',
        fields: { Status: global.autoreact ? 'ON' : 'OFF' },
        description: 'Reacts to incoming messages automatically.'
      });
    }

    if (Boolean(global.autoreact) === setting) {
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Auto-react is already *${setting ? 'on' : 'off'}*.`
      );
    }

    botState.setAutoreact(setting);
    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Auto-react is now *${setting ? 'on' : 'off'}*.`
    );
  }
};

const cdxCommand: CommandDefinition = {
  name: 'cdx',
  category: 'Bot',
  description: 'Show details for a command',
  usage: 'cdx <command>',
  order: 3,
  handler: async (ctx) => {
    registry.loadAll();
    const name = (ctx.fullText || '').trim().toLowerCase();

    if (!name) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        formatter.panel('cdx', {
          body: [
            'Show details for a command.',
            `${registry.getCommandNames().length} commands are available.`
          ].join('\n'),
          usage: `${config.prefix}cdx <command>`
        })
      );
    }

    const command = registry.get(name);

    if (!command) {
      return failed(ctx, 'I could not find that command.');
    }

    const access = command.ownerOnly
      ? command.sudoAllowed
        ? 'Owner/sudo'
        : 'Owner'
      : command.adminOnly
        ? 'Group admins'
        : command.groupOnly
          ? 'Group members'
          : 'Everyone';

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      formatter.panel(command.name, {
        label: 'COMMAND',
        fields: { Category: command.category, Access: access },
        description: `*Description:* ${command.description || 'No description.'}`
      })
    );
  }
};

const sudoCommand: CommandDefinition = {
  name: 'sudo',
  category: 'Owner',
  description: 'Manage sudo users',
  usage: SUDO_USAGE,
  ownerOnly: true,
  order: 4,
  handler: async (ctx) => {
    const action = (ctx.args[0] || '').toLowerCase();
    const sudoUsers = Array.isArray(global.sudoUsers) ? global.sudoUsers : [];

    if (!action) return missing(ctx, SUDO_USAGE);

    if (action === 'list') {
      if (sudoUsers.length === 0) {
        return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, 'There are no sudo users.');
      }

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Sudo users*\n\n${sudoUsers.map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`).join('\n')}`
      );
    }

    if (!['add', 'remove', 'del', 'delete'].includes(action)) {
      return missing(ctx, SUDO_USAGE);
    }

    const targetId = sudoNumber(ctx);

    if (!targetId) return missing(ctx, SUDO_USAGE);

    const existing = sudoUsers.some((jid: string) => groupHelpers.normalizeJid(jid) === targetId);

    if (action === 'add') {
      if (existing) return failed(ctx, 'That user is already a sudo user.');

      global.sudoUsers = [...sudoUsers, `${targetId}@s.whatsapp.net`];
      botState.save();
      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ Added +${targetId} as sudo.`);
    }

    if (!existing) return failed(ctx, 'That user is not a sudo user.');

    global.sudoUsers = sudoUsers.filter(
      (jid: string) => groupHelpers.normalizeJid(jid) !== targetId
    );
    botState.save();

    return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, `✓ Removed +${targetId} from sudo.`);
  }
};

const reactCommand: CommandDefinition = {
  name: 'react',
  category: 'Bot',
  description: 'React to a replied message',
  usage: 'react <emoji> (reply)',
  order: 10,
  handler: async (ctx) => {
    const emoji = (ctx.fullText || '').trim();

    if (!emoji) return missing(ctx, 'react <emoji> (reply)');

    const reaction = emoji;

    const info = groupHelpers.contextInfo(ctx.msg);
    const key = info?.stanzaId
      ? {
          remoteJid: ctx.sender,
          fromMe: false,
          id: info.stanzaId,
          participant: info.participant
        }
      : ctx.msg.key;

    try {
      await ctx.sock.sendMessage(ctx.sender, { react: { text: reaction, key } });
    } catch (err) {
      return failed(ctx, 'I could not react to that message.');
    }
  }
};

const cmdreactCommand: CommandDefinition = {
  name: 'cmdreact',
  category: 'Bot',
  description: 'Set the reaction emoji for a command',
  usage: 'cmdreact <command> <emoji>',
  ownerOnly: true,
  sudoAllowed: true,
  order: 13,
  handler: async (ctx) => {
    registry.loadAll();
    const name = (ctx.args[0] || '').toLowerCase();
    const emoji = ctx.args[1];

    if (!name || !emoji) return missing(ctx, 'cmdreact <command> <emoji>');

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
      `✓ ${config.prefix}${name} now reacts with ${reaction}.`
    );
  }
};

module.exports = [
  anticallCommand,
  autoreactCommand,
  cdxCommand,
  sudoCommand,
  reactCommand,
  cmdreactCommand
];

export {};
