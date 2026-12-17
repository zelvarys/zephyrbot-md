const { isViewOnceMessage } = require('../../utils/messageHelpers');

const MAX_ENTRIES = 200;
const TTL_MS = 60 * 60 * 1000;
const entries = new Map();

function prune(now = Date.now()) {
  for (const [id, entry] of entries) {
    if (now - entry.storedAt > TTL_MS) entries.delete(id);
  }

  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (!oldest) break;
    entries.delete(oldest);
  }
}

function remember(msg) {
  const id = msg?.key?.id;

  if (!id || !msg?.message) return;
  if (!isViewOnceMessage(msg.message)) return;

  entries.delete(id);
  entries.set(id, {
    message: msg.message,
    key: { ...msg.key },
    storedAt: Date.now()
  });
  prune();
}

function get(id) {
  if (!id) return null;

  prune();
  return entries.get(id) || null;
}

module.exports = { remember, get };
export {};
