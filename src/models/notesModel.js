const repo = require('./jsonRepository');
const config = require('../config');

// Notes are scoped per chat so the same name can exist in different groups
// and direct messages. The store is loaded lazily on first use.

function loadAll() {
  const data = repo.readJson(config.notesPath, { notes: {} });
  global.notes = data.notes && typeof data.notes === 'object' ? data.notes : {};
  return global.notes;
}

function saveAll() {
  repo.writeJson(config.notesPath, { notes: global.notes || {} });
}

function getChatNotes(chatJid) {
  if (!global.notes) loadAll();
  if (!global.notes[chatJid]) global.notes[chatJid] = {};
  return global.notes[chatJid];
}

function findKey(chatJid, name) {
  const target = String(name || '').trim().toLowerCase();
  if (!target) return null;

  const notes = getChatNotes(chatJid);
  return Object.keys(notes).find((key) => key.toLowerCase() === target) || null;
}

function add(chatJid, name, text, author) {
  const notes = getChatNotes(chatJid);
  const key = findKey(chatJid, name) || name;
  const existed = Boolean(notes[key]);

  notes[key] = {
    text,
    author,
    updatedAt: new Date().toISOString()
  };

  saveAll();
  return { existed, name: key };
}

function get(chatJid, name) {
  const key = findKey(chatJid, name);
  if (!key) return null;

  return { name: key, ...getChatNotes(chatJid)[key] };
}

function remove(chatJid, name) {
  const key = findKey(chatJid, name);
  if (!key) return false;

  delete getChatNotes(chatJid)[key];
  saveAll();
  return true;
}

function list(chatJid) {
  return Object.keys(getChatNotes(chatJid)).sort();
}

module.exports = { loadAll, saveAll, add, get, remove, list };
