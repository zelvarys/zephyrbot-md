const config = require('../../config');

// Shared daily AI quota. Provider, document, social, and chatbot commands draw
// from the same per-user counter so adding more AI commands does not multiply
// the budget.

function getTodayKey(userId: string): string {
  const today = new Date().toISOString().split('T')[0];
  return `${userId}_${today}`;
}

function canUse(userId: string): boolean {
  const key = getTodayKey(userId);
  const used = global.aiUsage.get(key) || 0;

  if (used >= config.dailyAiLimit) return false;

  global.aiUsage.set(key, used + 1);
  return true;
}

function remaining(userId: string): number {
  const used = global.aiUsage.get(getTodayKey(userId)) || 0;
  return Math.max(0, config.dailyAiLimit - used);
}

module.exports = { canUse, remaining };

export {};
