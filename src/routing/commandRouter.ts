const config = require('../config');
const registry = require('../core/commandRegistry');
const permissions = require('../core/permissions');
const state = require('../utils/stateHelpers');
const suggestions = require('../utils/suggestionHelpers');
const reactions = require('../utils/messageReactions');
const replies = require('../utils/replyHelpers');

async function routeCommand(sock, bot, msg, text, sender, userJid, isGroup) {
  registry.loadAll();

  if (text === `${config.prefix}!!` || text === '!!') {
    const repeated = state.getLastCommand(userJid);

    if (!repeated) {
      return replies.reply(sock, msg, sender, 'There is no previous command to repeat.');
    }

    text = repeated;
  }

  state.storeLastCommand(userJid, text, config.prefix);

  const withoutPrefix = text.slice(config.prefix.length).trim();
  const args = withoutPrefix.split(/ +/);
  const rawCommand = (args.shift() || '').toLowerCase();
  const fullText = withoutPrefix.slice(rawCommand.length).trim();

  const command = registry.get(rawCommand);

  if (!command) {
    const custom = global.customCommands?.[rawCommand];

    if (custom) {
      return handleCustom(sock, msg, sender, userJid, rawCommand, custom, fullText);
    }

    return handleUnknown(sock, msg, sender, rawCommand);
  }

  const cooldown = command.cooldown ?? config.commandCooldown;
  if (state.checkCooldown(userJid, command.name, cooldown)) return;

  const ctx = {
    sock,
    bot,
    msg,
    sender,
    userJid,
    args,
    fullText,
    isGroup,
    command: command.name,
    config
  };

  const access = await permissions.authorize(command, ctx);
  if (!access.ok) {
    return replies.reply(sock, msg, sender, access.message);
  }

  const emoji = reactions.getReactionForCommand(command.name);
  let reactionApplied = false;

  try {
    if (emoji) {
      await reactions.applyReaction(sock, sender, msg.key, emoji);
      reactionApplied = true;
    }

    await command.handler(ctx);
  } catch (err) {
    console.error(`Command "${command.name}" failed:`, (err as Error).message);

    await reactions.applyReaction(sock, sender, msg.key, '❌');
    reactionApplied = false;

    await replies.reply(sock, msg, sender, replies.unavailable());
  } finally {
    if (reactionApplied) {
      await reactions.removeReaction(sock, sender, msg.key);
    }
  }
}

async function handleCustom(sock, msg, sender, userJid, command, entry, argsText) {
  const template = typeof entry === 'string' ? entry : entry?.text;

  if (!template) {
    return replies.reply(sock, msg, sender, replies.unavailable());
  }

  const text = String(template)
    .replace(/{args}/g, argsText || '')
    .replace(/{user}/g, `@${userJid.split('@')[0].split(':')[0]}`)
    .replace(/{command}/g, command)
    .replace(/{prefix}/g, config.prefix);

  return replies.reply(sock, msg, sender, text);
}

async function handleUnknown(sock, msg, sender, command) {
  const suggestionText = suggestions.suggestCommand(command, config.prefix);
  let text = replies.unknownCommand(config.prefix);

  if (suggestionText) {
    text += `\n\nDid you mean: ${suggestionText}`;
  }

  await replies.reply(sock, msg, sender, text);
}

module.exports = { routeCommand };

export {};
