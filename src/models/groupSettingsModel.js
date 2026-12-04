const config = require('../config');
const repo = require('./jsonRepository');

// Per-group settings used by welcome/goodbye messages, anti-features, and
// other group toggles. Stored as a single JSON object keyed by group JID.
//
// Shape:
//   {
//     "<groupJid>": {
//       welcome: { enabled: boolean, text: string },
//       goodbye: { enabled: boolean, text: string },
//       antilink: boolean,
//       ...
//     }
//   }

function ensure() {
  if (!global.groupSettings || typeof global.groupSettings !== 'object') {
    global.groupSettings = {};
  }
  return global.groupSettings;
}

function loadAll() {
  const data = repo.readJson(config.groupSettingsPath, {});
  global.groupSettings = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  return Object.keys(global.groupSettings).length;
}

function save() {
  repo.writeJson(config.groupSettingsPath, ensure());
}

function get(groupJid) {
  if (!groupJid) return {};
  return ensure()[groupJid] || {};
}

function update(groupJid, patch) {
  if (!groupJid) return {};
  const current = get(groupJid);
  const next = { ...current, ...patch };
  ensure()[groupJid] = next;
  save();
  return next;
}

function all() {
  return ensure();
}

module.exports = { loadAll, save, get, update, all };
