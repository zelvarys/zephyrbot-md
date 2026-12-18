const fs = require('fs');
const path = require('path');
const config = require('../config');
const repo = require('./jsonRepository');
const groupHelpers = require('../utils/groupHelpers');

const SOURCE_RANK = {
  verifiedName: 2,
  notify: 3,
  name: 4
};

const FILE_VERSION = 2;
const authDir = path.join(path.dirname(config.dataDir), 'auth_info');

let records = new Map();
let idIndex = new Map();
let saveTimer = null;

function ensureMaps() {
  if (!global.contactNames || typeof global.contactNames !== 'object') {
    global.contactNames = {};
  }
}

function digitsFrom(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .trim()
    .split('@')[0]
    .split(':')[0]
    .replace(/\D/g, '');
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

function isIgnoredJid(value) {
  return /@(?:g\.us|broadcast|newsletter)$/i.test(String(value || ''));
}

function extractIdentity(contact) {
  let number = '';
  let lid = '';

  const add = (value, fallbackType) => {
    if (!value) return;
    const raw = String(value).trim();
    if (!raw || isIgnoredJid(raw)) return;
    const digits = digitsFrom(raw);
    if (!digits) return;

    if (/@lid$/i.test(raw)) {
      lid = lid || digits;
      return;
    }

    if (/@(?:s\.whatsapp\.net|c\.us)$/i.test(raw)) {
      number = number || digits;
      return;
    }

    if (/^\+?\d+$/.test(raw)) {
      if (fallbackType === 'lid') lid = lid || digits;
      else number = number || digits;
    }
  };

  add(contact.lid, 'lid');
  add(contact.phoneNumber, 'number');
  add(contact.phone, 'number');
  add(contact.number, 'number');
  add(contact.id, 'number');
  add(contact.jid, 'number');

  return { number, lid };
}

function recordIds(record) {
  return [record.number, record.lid].filter(Boolean);
}

function recordKey(record) {
  if (record.number) return `pn:${record.number}`;
  if (record.lid) return `lid:${record.lid}`;
  return '';
}

function normalizeRecord(record) {
  if (!record || typeof record !== 'object') return null;

  const name = typeof record.name === 'string' ? record.name.trim() : '';
  if (!groupHelpers.isUsableContactName(name)) return null;

  const number = digitsFrom(record.number || record.phone || '');
  const lid = digitsFrom(record.lid || '');
  if (!number && !lid) return null;

  return {
    name,
    number,
    lid,
    source: typeof record.source === 'string' ? record.source : 'notify'
  };
}

function mergeRecords(base, incoming) {
  const incomingRank = rankFor(incoming.source);
  const baseRank = base.source ? rankFor(base.source) : base.name ? 0 : -1;
  const useIncomingName = !base.name || incomingRank >= baseRank;

  return {
    name: useIncomingName ? incoming.name : base.name,
    number: base.number || incoming.number,
    lid: base.lid || incoming.lid,
    source: useIncomingName ? incoming.source : base.source
  };
}

function sameRecord(a, b) {
  return (
    a.name === b.name &&
    a.number === b.number &&
    a.lid === b.lid &&
    a.source === b.source
  );
}

function indexRecord(record) {
  const key = recordKey(record);
  if (!key) return;

  records.set(key, record);
  for (const id of recordIds(record)) {
    idIndex.set(id, record);
    global.contactNames[id] = record.name;
  }
}

function removeFromIndex(record) {
  const key = recordKey(record);
  if (key) records.delete(key);

  for (const id of recordIds(record)) {
    if (idIndex.get(id) === record) {
      idIndex.delete(id);
      delete global.contactNames[id];
    }
  }
}

function applyRecord(record) {
  ensureMaps();

  const incoming = normalizeRecord(record);
  if (!incoming) return false;

  const matches = new Set();
  for (const id of recordIds(incoming)) {
    const existing = idIndex.get(id);
    if (existing) matches.add(existing);
  }

  let merged = incoming;
  const existingList = [...matches];
  for (const existing of existingList) {
    merged = mergeRecords(existing, merged);
  }

  if (existingList.length === 1 && sameRecord(existingList[0], merged)) {
    return false;
  }

  for (const existing of existingList) {
    removeFromIndex(existing);
  }
  indexRecord(merged);
  return true;
}

function readMappingValue(filePath) {
  try {
    return digitsFrom(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return '';
  }
}

function resolveLegacyIds(key) {
  const pnFile = path.join(authDir, `lid-mapping-${key}.json`);
  if (fs.existsSync(pnFile)) {
    const lid = readMappingValue(pnFile);
    if (lid) return { number: key, lid };
  }

  const lidFile = path.join(authDir, `lid-mapping-${key}_reverse.json`);
  if (fs.existsSync(lidFile)) {
    const number = readMappingValue(lidFile);
    if (number) return { number, lid: key };
  }

  return { number: key, lid: '' };
}

function loadLegacy(entries) {
  const grouped = new Map();

  for (const [jid, value] of Object.entries(entries)) {
    const key = digitsFrom(jid);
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

    const identity = resolveLegacyIds(key);
    const record = normalizeRecord({
      name: rawName,
      source,
      number: identity.number,
      lid: identity.lid
    });
    if (!record) continue;

    const groupKey = recordKey(record);
    const existing = grouped.get(groupKey);
    grouped.set(groupKey, existing ? mergeRecords(existing, record) : record);
  }

  for (const record of grouped.values()) {
    applyRecord(record);
  }
}

function loadAll() {
  ensureMaps();
  global.contactNames = {};
  records = new Map();
  idIndex = new Map();

  const data = repo.readJson(config.contactNamesPath, null);
  if (!data || typeof data !== 'object') return 0;

  if (Array.isArray(data.contacts)) {
    for (const item of data.contacts) {
      if (!item || typeof item !== 'object') continue;
      applyRecord({
        name: item.name,
        source: item.source,
        number: item.number || item.phone,
        lid: item.lid
      });
    }
    return records.size;
  }

  const entries =
    data.names && typeof data.names === 'object' ? data.names : data;
  if (!entries || typeof entries !== 'object') return 0;

  loadLegacy(entries);

  const loaded = records.size;
  if (loaded > 0) saveAll();
  return loaded;
}

function saveAll() {
  ensureMaps();
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  const contacts = [...records.values()]
    .filter(
      (record) =>
        groupHelpers.isUsableContactName(record.name) &&
        (record.number || record.lid)
    )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((record) => {
      const item = { name: record.name };
      if (record.number) item.number = record.number;
      if (record.lid) item.lid = record.lid;
      item.source = record.source || 'notify';
      return item;
    });

  repo.writeJson(config.contactNamesPath, {
    version: FILE_VERSION,
    contacts
  });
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

  const identity = extractIdentity(contact);
  if (!identity.number && !identity.lid) return false;

  const changed = applyRecord({
    name: best.name,
    source: best.source,
    number: identity.number,
    lid: identity.lid
  });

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
