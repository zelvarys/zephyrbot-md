const config = require('../config');
const repo = require('./jsonRepository');

// Combined bot state: public/private mode, chatbot on/off, and per-group
// AI moods. Persisted to config.botSettingsPath.
//
// Shape:
//   {
//     mode: 'public' | 'private',
//     chatbot: boolean,
//     groupMoods: { "<groupJid>": "roast" | "chill" }
//   }

function ensureMoods() {
  if (!global.groupMoods || typeof global.groupMoods !== 'object') {
    global.groupMoods = {};
  }
  return global.groupMoods;
}

function load() {
  const data = repo.readJson(config.botSettingsPath, null);

  if (!data) {
    global.botMode = 'public';
    global.chatbotState = false;
    global.groupMoods = {};
    global.sudoUsers = [];
    save();
    return;
  }

  global.botMode = data.mode === 'private' ? 'private' : 'public';
  global.chatbotState = data.chatbot === true;
  global.groupMoods = data.groupMoods && typeof data.groupMoods === 'object'
    ? data.groupMoods
    : {};
  global.sudoUsers = Array.isArray(data.sudo) ? data.sudo : [];
}

function save() {
  repo.writeJson(config.botSettingsPath, {
    mode: global.botMode,
    chatbot: global.chatbotState,
    groupMoods: ensureMoods(),
    sudo: Array.isArray(global.sudoUsers) ? global.sudoUsers : []
  });
}

function setMode(mode) {
  global.botMode = mode;
  save();
}

function setChatbot(enabled) {
  global.chatbotState = enabled;
  save();
}

function getMode() {
  return global.botMode;
}

function isChatbotEnabled() {
  return global.chatbotState;
}

function getSudoUsers() {
  return Array.isArray(global.sudoUsers) ? global.sudoUsers : [];
}

// Returns the mood for a chat JID. Group chats use their stored mood.
// Private chats always return 'chill'.
function getMood(chatJid) {
  if (!chatJid) return config.defaultMood;
  if (!chatJid.endsWith('@g.us')) return 'chill';
  return ensureMoods()[chatJid] || config.defaultMood;
}

function setMood(chatJid, mood) {
  if (!chatJid.endsWith('@g.us')) return false;
  if (!config.moods.includes(mood)) return false;

  ensureMoods()[chatJid] = mood;
  save();
  return true;
}

module.exports = {
  load,
  save,
  setMode,
  setChatbot,
  getMode,
  isChatbotEnabled,
  getSudoUsers,
  getMood,
  setMood
};