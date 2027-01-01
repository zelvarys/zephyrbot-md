const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;

const entries = new Map();

function prune() {
  const cutoff = Date.now() - TTL_MS;
  for (const [messageId, entry] of entries.entries()) {
    if (entry.createdAt <= cutoff) entries.delete(messageId);
  }
}

function remember(messageId, entry) {
  if (!messageId) return;
  prune();
  entries.set(messageId, { ...entry, createdAt: Date.now() });

  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (!oldest) break;
    entries.delete(oldest);
  }
}

function registerShopMessage(messageId, chatJid, itemIds) {
  remember(messageId, {
    type: 'shop',
    chatJid,
    itemIds: Array.isArray(itemIds) ? itemIds.slice() : []
  });
}

function registerInventoryMessage(messageId, chatJid, userJid, itemIds) {
  remember(messageId, {
    type: 'inventory',
    chatJid,
    userJid,
    itemIds: Array.isArray(itemIds) ? itemIds.slice() : []
  });
}

function get(messageId) {
  prune();
  return entries.get(messageId) || null;
}

function clear() {
  entries.clear();
}

module.exports = {
  registerShopMessage,
  registerInventoryMessage,
  get,
  clear
};
