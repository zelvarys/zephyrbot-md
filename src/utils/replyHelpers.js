// Central user-facing replies. Keep failures short, friendly, and free of
// provider names, stack traces, and raw API errors.

const UNAVAILABLE = "I couldn't process that right now. Please try again later.";

function unavailable() {
  return UNAVAILABLE;
}

function missingInput(usage, prefix = '/') {
  if (!usage) return 'I need a little more information to do that.';
  return `I need a little more information. Try ${prefix}${usage}`;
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

function unknownCommand(prefix = '/') {
  return `I don't know that command. Type ${prefix}menu to see what I can do.`;
}

async function reply(sock, msg, sender, text) {
  return sock.sendMessage(sender, { text }, { quoted: msg });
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
  reply
};
