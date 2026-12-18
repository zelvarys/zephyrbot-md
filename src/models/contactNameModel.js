const config = require('../config');
const repo = require('./jsonRepository');
const groupHelpers = require('../utils/groupHelpers');

// Persistent cache of WhatsApp display/push names keyed by normalized JID.
// Names only come from contacts, messages, and history sync; group metadata
// does not reliably include them.

const SOURCE_RANK = {
  verifiedName: 2,
  notify: 3,
  name: 4
};

let sourceByKey = {};
let saveTimer = null;

function ensureMaps() {
  if (!global.contactNames || typeof global.contactNames !== 'object') {
    global.contactNames = {};
  }
}

function normalizeKey(jid) {
  if (typeof jid !== 'string' || !jid) return '';
  if (/@(?:g\.us|broadcast|newsletter)$/i.test(jid)) return '';
  return groupHelpers.normalizeJid(jid);
}

function rankFor(source) {
  return SOURCE_RANK[source] || 0;
}

function pickBest(contact) {
  const candidates = [
    [contact.name, 'name'],
    [contact.display_name, 'name'],
    [contact.notify, 'notify'],
    [contact.verifiedName, 'verifiedName']
  ];

  let best = null;
  let bestRank = -1;

  for (const [rawName, source] of candidates) {
    if (!groupHelpers.isUsableContactName(rawName)) continue;
    const rank = rankFor(source);
    if (rank > bestRank) {
      best = { name: rawName.trim(), source };
      bestRank = rank;
    }
  }

  return best;
}

function loadAll() {
  ensureMaps();
  sourceByKey = {};

  const data = repo.readJson(config.contactNamesPath, null);
  if (!data || typeof data !== 'object') return 0;

  const entries =
    data.names && typeof data.names === 'object' ? data.names : data;
  let loaded = 0;

  for (const [jid, value] of Object.entries(entries)) {
    const key = normalizeKey(jid);
    if (!key) continue;

    let rawName = '';
    let source = 'notify';

    if (typeof value === 'string') {
      rawName = value;
    } else if (value && typeof value === 'object') {
      rawName = value.name;
      source = typeof value.source === 'string' ? value.source : 'notify';
    }

    if (!groupHelpers.isUsableContactName(rawName)) continue;

    global.contactNames[key] = String(rawName).trim();
    sourceByKey[key] = source;
    loaded++;
  }

  return loaded;
}

function saveAll() {
  ensureMaps();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  const names = {};
  for (const [key, rawName] of Object.entries(global.contactNames)) {
    if (!groupHelpers.isUsableContactName(rawName)) continue;
    names[key] = {
      name: String(rawName).trim(),
      source: sourceByKey[key] || 'notify'
    };
  }

  repo.writeJson(config.contactNamesPath, { version: 1, names });
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveAll();
  }, 1000);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

function rememberContact(contact) {
  if (!contact || typeof contact !== 'object') return false;

  const best = pickBest(contact);
  if (!best) return false;

  ensureMaps();
  const ids = [contact.id, contact.jid, contact.lid, contact.phoneNumber];
  let changed = false;

  for (const jid of ids) {
    const key = normalizeKey(jid);
    if (!key) continue;

    const current = global.contactNames[key];
    const currentUsable = groupHelpers.isUsableContactName(current);
    const currentRank = sourceByKey[key]
      ? rankFor(sourceByKey[key])
      : currentUsable
        ? rankFor('notify')
        : 0;
    const incomingRank = rankFor(best.source);

    if (currentUsable && incomingRank < currentRank) continue;
    if (currentUsable && current === best.name && sourceByKey[key] === best.source) continue;

    global.contactNames[key] = best.name;
    sourceByKey[key] = best.source;
    changed = true;
  }

  if (changed) scheduleSave();
  return changed;
}

function rememberContacts(contacts) {
  if (Array.isArray(contacts)) {
    let changed = false;
    for (const contact of contacts) {
      if (rememberContact(contact)) changed = true;
    }
    return changed;
  }
  return rememberContact(contacts);
}

module.exports = {
  loadAll,
  saveAll,
  rememberContact,
  rememberContacts
};
