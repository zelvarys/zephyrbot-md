// Detects whether the bot was @mentioned in a message. WhatsApp delivers
// mentions as either a phone-number JID or a LID, so both are checked.

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { unwrapMessage } = require('./messageHelpers');

function getBotLid() {
  if (global.botInstance && global.botInstance.botLid) {
    return global.botInstance.botLid;
  }

  // Fallback for the window between process start and the first
  // connection open, during which botInstance.botLid is not yet set.
  try {
    const credsPath = path.join(__dirname, '../../auth_info/creds.json');
    if (fs.existsSync(credsPath)) {
      const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
      if (creds && creds.me && creds.me.lid) {
        const lid = creds.me.lid.split(':')[0].split('@')[0];
        if (global.botInstance) global.botInstance.botLid = lid;
        return lid;
      }
    }
  } catch (err) {
    // Caller treats a missing LID as no LID.
  }

  return null;
}

function getBotNumber() {
  const botUserId = global.botInstance ? global.botInstance.botUserId : null;
  if (!botUserId) return null;
  return botUserId.split(':')[0].split('@')[0];
}

function collectMentionedJids(msg) {
  const message = unwrapMessage(msg?.message);
  if (!message) return [];

  const mentioned = [];

  for (const value of Object.values(message)) {
    if (!value || typeof value !== 'object') continue;

    const contextInfo = value.contextInfo;
    if (Array.isArray(contextInfo?.mentionedJid)) {
      mentioned.push(...contextInfo.mentionedJid);
    }
  }

  if (Array.isArray(message.contextInfo?.mentionedJid)) {
    mentioned.push(...message.contextInfo.mentionedJid);
  }

  return mentioned;
}

function isBotMentioned(msg, text) {
  const botNumber = getBotNumber();
  const botLid = getBotLid();

  const mentionedJids = collectMentionedJids(msg);
  if (mentionedJids.length > 0) {
    const hit = mentionedJids.some((mentionedJid) => {
      const clean = mentionedJid.split(':')[0].split('@')[0];
      if (botNumber && clean === botNumber) return true;
      if (botLid && clean === botLid) return true;
      return false;
    });

    if (hit) return true;
  }

  if (text) {
    const lower = text.toLowerCase();
    if (
      lower.includes('@zephyrbot') ||
      lower.includes('@bot') ||
      lower.includes(`@${config.botName.toLowerCase()}`) ||
      (botNumber && lower.includes(`@${botNumber}`)) ||
      (botLid && lower.includes(`@${botLid}`))
    ) {
      return true;
    }
  }

  return false;
}

module.exports = { isBotMentioned, getBotLid, getBotNumber };