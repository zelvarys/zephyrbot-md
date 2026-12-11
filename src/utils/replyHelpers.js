// Central user-facing replies. Keep failures short, friendly, and free of
// provider names, stack traces, and raw API errors.

const formatter = require('./commandFormat');
const config = require('../config');

const UNAVAILABLE = "I couldn't process that right now. Please try again later.";

function unavailable() {
  return UNAVAILABLE;
}

function commandDescription(command) {
  try {
    const registry = require('../core/commandRegistry');
    return registry.get(command)?.description || '';
  } catch (err) {
    return '';
  }
}

function missingInput(usage, prefix = config.prefix, options = {}) {
  const values = (Array.isArray(usage) ? usage : [usage])
    .map((item) => String(item || '').trim())
    .filter(Boolean);
  const first = values[0] || '';
  const command = options.command || first.split(/\s+/)[0].replace(/^[!/]/, '') || 'command';
  const usageLine = values.map((item) => `${prefix}${item}`);

  return formatter.panel(command, {
    label: options.label || 'USAGE',
    fields: options.fields || {},
    body: options.body || '',
    description:
      options.description ||
      commandDescription(command) ||
      'Use this command with one of the forms below.',
    usage: usageLine
  });
}

function invalidInput(reason) {
  if (!reason) return "I couldn't do that. Please check your input and try again.";
  return `I couldn't do that. ${reason}`;
}

function noPermission(message) {
  return message || "You don't have permission to use that.";
}

function notInGroup() {
  return 'That command only works in a group.';
}

function ownerOnly() {
  return 'That command is only available to the bot owner.';
}

function adminOnly() {
  return 'That command is only available to group admins.';
}

function unknownCommand(prefix = config.prefix) {
  return `I don't know that command. Type ${prefix}menu to see what I can do.`;
}

async function reply(sock, msg, sender, text) {
  return sock.sendMessage(sender, { text }, { quoted: msg });
}

async function rawReply(sock, msg, sender, text) {
  return sock.sendMessage(sender, { text, raw: true }, { quoted: msg });
}

async function plainReply(sock, msg, sender, text) {
  return sock.sendMessage(
    sender,
    { text: String(text ?? '').trim(), raw: true },
    { quoted: msg }
  );
}

module.exports = {
  UNAVAILABLE,
  unavailable,
  missingInput,
  invalidInput,
  noPermission,
  notInGroup,
  ownerOnly,
  adminOnly,
  unknownCommand,
  reply,
  rawReply,
  plainReply
};
