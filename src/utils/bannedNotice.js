const config = require('../config');
const { renderBlockAscii } = require('./asciiArt');

const notified = new Set();

function userKey(jid) {
  return String(jid || '').split('@')[0].split(':')[0];
}

function xAscii() {
  return renderBlockAscii('X');
}

function bannedMessage() {
  const name = config.botName || 'this bot';
  return `${xAscii()}\n\n✗ You have been banned from using ${name}.`;
}

async function notifyBannedUser(sock, jid) {
  const key = userKey(jid);
  if (!sock || !jid || !key || notified.has(key)) return false;

  let target = jid;
  if (String(jid).endsWith('@lid')) {
    try {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid);
      if (pn) target = pn;
    } catch (err) {
      // Try the original JID below.
    }
  }

  try {
    await sock.sendMessage(target, { text: bannedMessage() });
    notified.add(key);
    notified.add(userKey(target));
    return true;
  } catch (err) {
    return false;
  }
}

function clearBannedNotice(jid) {
  const key = userKey(jid);
  if (key) notified.delete(key);
}

module.exports = { xAscii, bannedMessage, notifyBannedUser, clearBannedNotice };
