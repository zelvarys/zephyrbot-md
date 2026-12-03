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

function add(chatJid, name, text, author) {
  const notes = getChatNotes(chatJid);
  const existed = Boolean(notes[name]);

  notes[name] = {
    text,
    author,
    updatedAt: new Date().toISOString()
  };

  saveAll();
  return existed;
}

function get(chatJid, name) {
  return getChatNotes(chatJid)[name] || null;
}

function remove(chatJid, name) {
  const notes = getChatNotes(chatJid);

  if (!notes[name]) return false;

  delete notes[name];
  saveAll();
  return true;
}

function list(chatJid) {
  return Object.keys(getChatNotes(chatJid)).sort();
}

module.exports = { loadAll, saveAll, add, get, remove, list };
