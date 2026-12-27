const config = require('../config');

const MAX_MESSAGES = config.summaryMaxMessages;

function getChatHistory(chatJid) {
  return (global.chatHistory && global.chatHistory[chatJid]) || [];
}

function appendChatMessage(chatJid, sender, text) {
  if (!chatJid || !sender || typeof text !== 'string' || !text.trim()) return;

  if (!global.chatHistory) global.chatHistory = {};
  if (!global.chatHistory[chatJid]) global.chatHistory[chatJid] = [];

  const history = global.chatHistory[chatJid];
  history.push({
    sender,
    text,
    timestamp: Date.now()
  });

  while (history.length > MAX_MESSAGES) {
    history.shift();
  }
}

function appendBotMessage(chatJid, text) {
  appendChatMessage(chatJid, config.botName, text);
}

function isBotSender(sender) {
  return sender === config.botName;
}

function clearChatHistory(chatJid) {
  if (global.chatHistory && global.chatHistory[chatJid]) {
    delete global.chatHistory[chatJid];
    return true;
  }
  return false;
}

module.exports = {
  MAX_MESSAGES,
  getChatHistory,
  appendChatMessage,
  appendBotMessage,
  isBotSender,
  clearChatHistory
};
