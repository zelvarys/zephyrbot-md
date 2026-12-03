const repo = require('./jsonRepository');
const config = require('../config');

// AFK status is per user and shared across chats. It is cleared as soon as
// the user sends another message. JIDs are compared without the device or
// server suffix so a phone-number JID and a LID for the same user match.

function normalize(jid) {
  if (!jid || typeof jid !== 'string') return '';
  return jid.split('@')[0].split(':')[0];
}

function loadAll() {
  const data = repo.readJson(config.afkPath, { afk: {} });
  global.afk = data.afk && typeof data.afk === 'object' ? data.afk : {};
  return global.afk;
}

function saveAll() {
  repo.writeJson(config.afkPath, { afk: global.afk || {} });
}

function findKey(jid) {
  if (!global.afk) loadAll();

  if (global.afk[jid]) return jid;

  const id = normalize(jid);
  if (!id) return null;

  return Object.keys(global.afk).find((key) => normalize(key) === id) || null;
}

function get(jid) {
  const key = findKey(jid);
  return key ? global.afk[key] : null;
}

function set(jid, reason, chatJid) {
  if (!global.afk) loadAll();

  const existingKey = findKey(jid);
  const key = existingKey || jid;
  const existed = Boolean(existingKey);

  global.afk[key] = {
    reason: (reason || 'Away').trim() || 'Away',
    since: new Date().toISOString(),
    chat: chatJid
  };

  saveAll();
  return existed;
}

function remove(jid) {
  const key = findKey(jid);
  if (!key) return false;

  delete global.afk[key];
  saveAll();
  return true;
}

module.exports = { loadAll, saveAll, get, set, remove };
