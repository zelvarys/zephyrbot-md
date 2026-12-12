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
  'sudo list [number]'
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
          description: 'Show details for a command.',
          body: `${registry.getCommandNames().length} commands are available.`,
          usage: `${config.prefix}cdx <command>`
        })
      );
    }

    const command = registry.get(name);

    if (!command) {
      return failed(ctx, 'I could not find that command.');
    }

    const access = command.ownerOnly
      ? 'Owner/sudo'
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
        description: command.description || 'No description.',
        usage: `${config.prefix}${command.usage}`
      })
    );
  }
};

const sudoCommand: CommandDefinition = {
  name: 'sudo',
  category: 'Bot',
  description: 'Manage sudo users',
  usage: SUDO_USAGE,
  ownerOnly: true,
  order: 4,
  handler: async (ctx) => {
    const action = (ctx.args[0] || '').toLowerCase();
    const sudoUsers = Array.isArray(global.sudoUsers) ? global.sudoUsers : [];

    if (!action || action === 'list') {
      const targetId = sudoNumber(ctx);

      if (String(ctx.args[1] || '').trim() && !targetId) {
        return failed(ctx, 'Use a valid phone number.');
      }

      if (targetId) {
        const existing = sudoUsers.some(
          (jid: string) => groupHelpers.normalizeJid(jid) === targetId
        );

        return existing
          ? replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ +${targetId} is a sudo user.`)
          : failed(ctx, `+${targetId} is not a sudo user.`);
      }

      if (sudoUsers.length === 0) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no sudo users.');
      }

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Sudo users*\n${sudoUsers.map((jid: string) => `• +${groupHelpers.jidToNumber(jid)}`).join('\n')}`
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
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Added +${targetId} as sudo.`);
    }

    if (!existing) return failed(ctx, 'That user is not a sudo user.');

    global.sudoUsers = sudoUsers.filter(
      (jid: string) => groupHelpers.normalizeJid(jid) !== targetId
    );
    botState.save();

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Removed +${targetId} from sudo.`);
  }
};

const delcmdCommand: CommandDefinition = {
  name: 'delcmd',
  category: 'Bot',
  description: 'Delete a custom command',
  usage: 'delcmd <name>',
  ownerOnly: true,
  order: 5,
  handler: async (ctx) => {
    const name = (ctx.args[0] || '').toLowerCase();

    if (!name) return missing(ctx, 'delcmd <name>');

    const removed = botState.deleteCustomCommand(name);

    if (!removed) return failed(ctx, 'That custom command does not exist.');

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Deleted custom command *${name}*.`);
  }
};

const delvarCommand: CommandDefinition = {
  name: 'delvar',
  category: 'Bot',
  description: 'Delete a stored variable',
  usage: 'delvar <name>',
  ownerOnly: true,
  order: 6,
  handler: async (ctx) => {
    const name = ctx.args[0];

    if (!name) return missing(ctx, 'delvar <name>');

    const removed = botState.deleteVar(name);

    if (!removed) return failed(ctx, 'That variable is not set.');

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `✓ Deleted variable *${name}*.`);
  }
};

const getvarCommand: CommandDefinition = {
  name: 'getvar',
  category: 'Bot',
  description: 'Read a stored variable',
  usage: 'getvar <name>',
  ownerOnly: true,
  order: 7,
  handler: async (ctx) => {
    const name = ctx.args[0];

    if (!name) return missing(ctx, 'getvar <name>');

    const value = botState.getVar(name);

    if (value === null) return failed(ctx, 'That variable is not set.');

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `*${name}*\n${value}`);
  }
};

const listvarCommand: CommandDefinition = {
  name: 'listvar',
  category: 'Bot',
  description: 'List stored variables',
  usage: 'listvar',
  ownerOnly: true,
  order: 8,
  handler: async (ctx) => {
    const vars = botState.listVars();
    const names = Object.keys(vars);

    if (names.length === 0) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, 'There are no stored variables.');
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Variables* (${names.length})\n${names.map((name) => `• ${name}`).join('\n')}`
    );
  }
};

const listcmdCommand: CommandDefinition = {
  name: 'listcmd',
  category: 'Bot',
  description: 'List custom commands',
  usage: 'listcmd',
  order: 9,
  handler: async (ctx) => {
    const custom = botState.listCustomCommands();
    const names = Object.keys(custom).sort();

    if (names.length === 0) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `There are no custom commands.\nUse ${config.prefix}menu to see built-in commands.`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Custom commands* (${names.length})\n${names.map((name) => `• ${config.prefix}${name}`).join('\n')}`
    );
  }
};

const reactCommand: CommandDefinition = {
  name: 'react',
  category: 'Bot',
  description: 'React to a replied message',
  usage: 'react <emoji> (reply to a message)',
  order: 10,
  handler: async (ctx) => {
    const emoji = (ctx.fullText || '').trim();

    if (!emoji) return missing(ctx, 'react <emoji> (reply to a message)');

    const reaction = reactions.normalizeReaction(emoji);
    if (!reaction) {
      return failed(ctx, `Use only: ${reactions.ALLOWED_REACTIONS.join(' ')}`);
    }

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

const reloadCommand: CommandDefinition = {
  name: 'reload',
  category: 'Bot',
  description: 'Reload command modules',
  usage: 'reload',
  ownerOnly: true,
  order: 11,
  handler: async (ctx) => {
    try {
      registry.reload();
      const problems = registry.getProblems();

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✓ Reloaded ${registry.getCommandNames().length} commands.` +
          (problems.length ? `\n! ${problems.length} problem(s) detected.` : '')
      );
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const cmdreactCommand: CommandDefinition = {
  name: 'cmdreact',
  category: 'Bot',
  description: 'Set the reaction emoji for a command',
  usage: 'cmdreact <command> <emoji>',
  ownerOnly: true,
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

const FANCY_UPPER = 0x1d400;
const FANCY_LOWER = 0x1d41a;
const FANCY_DIGIT = 0x1d7ce;

function toFancy(text: string): string {
  const output: string[] = [];

  for (const character of Array.from(text)) {
    const code = character.codePointAt(0)!;

    if (code >= 65 && code <= 90) {
      output.push(String.fromCodePoint(FANCY_UPPER + (code - 65)));
    } else if (code >= 97 && code <= 122) {
      output.push(String.fromCodePoint(FANCY_LOWER + (code - 97)));
    } else if (code >= 48 && code <= 57) {
      output.push(String.fromCodePoint(FANCY_DIGIT + (code - 48)));
    } else {
      output.push(character);
    }
  }

  return output.join('');
}

const fancyCommand: CommandDefinition = {
  name: 'fancy',
  category: 'Bot',
  description: 'Convert text to fancy Unicode letters',
  usage: 'fancy <text>',
  order: 14,
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();

    if (!text) return missing(ctx, 'fancy <text>');

    return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, toFancy(text));
  }
};

module.exports = [
  anticallCommand,
  autoreactCommand,
  cdxCommand,
  sudoCommand,
  delcmdCommand,
  delvarCommand,
  getvarCommand,
  listvarCommand,
  listcmdCommand,
  reactCommand,
  reloadCommand,
  cmdreactCommand,
  fancyCommand
];

export {};
