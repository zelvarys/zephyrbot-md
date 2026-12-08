const config = require('../config');

// Applies and removes emoji reactions on messages.
// Reactions are cosmetic — failures are swallowed.

const ALLOWED_REACTIONS = ['💭', '💬', '⚠️', '❌️', '✅️', '🔍', '⏳️'];
const REACTION_ALIASES = {
  '💭': '💭',
  '💬': '💬',
  '⚠': '⚠️',
  '⚠️': '⚠️',
  '❌': '❌️',
  '❌️': '❌️',
  '✅': '✅️',
  '✅️': '✅️',
  '🔍': '🔍',
  '⏳': '⏳️',
  '⏳️': '⏳️'
};

function normalizeReaction(emoji) {
  const value = String(emoji ?? '').trim();
  if (!value) return null;
  return REACTION_ALIASES[value] || null;
}

async function applyReaction(sock, chatId, messageKey, emoji) {
  const reaction = normalizeReaction(emoji);
  if (!reaction) return;

  try {
    await sock.sendMessage(chatId, {
      react: { text: reaction, key: messageKey }
    });
  } catch (err) {
    // Silent — reactions are cosmetic
  }
}

async function removeReaction(sock, chatId, messageKey) {
  try {
    await sock.sendMessage(chatId, {
      react: { text: '', key: messageKey }
    });
  } catch (err) {
    // Silent
  }
}

// Returns the emoji configured for a command, then its category default.
function getReactionForCommand(command, category) {
  if (!command) return null;

  const candidates = [
    global.commandReactions?.[command],
    config.commandReactions[command],
    config.categoryReactions?.[category]
  ];

  for (const candidate of candidates) {
    const reaction = normalizeReaction(candidate);
    if (reaction) return reaction;
  }

  return null;
}

module.exports = {
  ALLOWED_REACTIONS,
  normalizeReaction,
  applyReaction,
  removeReaction,
  getReactionForCommand
};