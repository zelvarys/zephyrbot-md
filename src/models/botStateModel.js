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
    global.botVars = {};
    global.customCommands = {};
    global.commandReactions = {};
    global.anticall = false;
    global.autoreact = false;
    save();
    return;
  }

  global.botMode = data.mode === 'private' ? 'private' : 'public';
  global.chatbotState = data.chatbot === true;
  global.groupMoods = data.groupMoods && typeof data.groupMoods === 'object'
    ? data.groupMoods
    : {};
  global.sudoUsers = Array.isArray(data.sudo) ? data.sudo : [];
  global.botVars = data.vars && typeof data.vars === 'object' ? data.vars : {};
  global.customCommands =
    data.customCommands && typeof data.customCommands === 'object' ? data.customCommands : {};
  global.commandReactions =
    data.reactions && typeof data.reactions === 'object' ? data.reactions : {};
  global.anticall = data.anticall === true;
  global.autoreact = data.autoreact === true;
}

function save() {
  repo.writeJson(config.botSettingsPath, {
    mode: global.botMode,
    chatbot: global.chatbotState,
    groupMoods: ensureMoods(),
    sudo: Array.isArray(global.sudoUsers) ? global.sudoUsers : [],
    vars: global.botVars || {},
    customCommands: global.customCommands || {},
    reactions: global.commandReactions || {},
    anticall: global.anticall === true,
    autoreact: global.autoreact === true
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
function getVar(name) {
  return (global.botVars || {})[name] ?? null;
}

function setVar(name, value) {
  if (!global.botVars) global.botVars = {};
  global.botVars[name] = value;
  save();
}

function deleteVar(name) {
  if (!global.botVars) return false;
  if (!(name in global.botVars)) return false;
  delete global.botVars[name];
  save();
  return true;
}

function listVars() {
  return { ...(global.botVars || {}) };
}

function setCustomCommand(name, text) {
  if (!global.customCommands) global.customCommands = {};
  global.customCommands[name] = text;
  save();
}

function deleteCustomCommand(name) {
  if (!global.customCommands) return false;
  if (!(name in global.customCommands)) return false;
  delete global.customCommands[name];
  save();
  return true;
}

function listCustomCommands() {
  return { ...(global.customCommands || {}) };
}

function setCommandReaction(command, emoji) {
  if (!global.commandReactions) global.commandReactions = {};
  global.commandReactions[command] = emoji;
  save();
}

function setAnticall(enabled) {
  global.anticall = enabled;
  save();
}

function setAutoreact(enabled) {
  global.autoreact = enabled;
  save();
}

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
  getVar,
  setVar,
  deleteVar,
  listVars,
  setCustomCommand,
  deleteCustomCommand,
  listCustomCommands,
  setCommandReaction,
  setAnticall,
  setAutoreact,
  getMood,
  setMood
};