const crypto = require('crypto');
const replies = require('./replyHelpers');

const TTL_MS = 10 * 60 * 1000;
const pending = new Map();

function keyFor(chatJid, userJid) {
  return `${chatJid}:${userJid}`;
}

function prune() {
  const now = Date.now();
  for (const [key, entry] of pending.entries()) {
    if (entry.expiresAt <= now) pending.delete(key);
  }
}

function create(chatJid, userJid, action) {
  prune();
  const token = crypto.randomBytes(8).toString('hex');
  pending.set(keyFor(chatJid, userJid), {
    token,
    action,
    expiresAt: Date.now() + TTL_MS
  });
  return token;
}

function discard(chatJid, userJid) {
  pending.delete(keyFor(chatJid, userJid));
}

function take(chatJid, userJid, token) {
  const key = keyFor(chatJid, userJid);
  const entry = pending.get(key);

  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pending.delete(key);
    return null;
  }
  if (entry.token !== token) return null;

  pending.delete(key);
  return entry.action;
}

function parseId(value) {
  const match = /^(confirm|cancel):([a-f0-9]+)$/i.exec(String(value || '').trim());
  if (!match) return null;
  return { decision: match[1].toLowerCase(), token: match[2].toLowerCase() };
}

async function prompt(sock, msg, sender, options) {
  const body = String(options.body || '').trim().slice(0, 1000);
  const footer = String(options.footer || '').trim().slice(0, 60);
  const buttons = [
    {
      type: 'quick_reply',
      id: `confirm:${options.token}`,
      text: String(options.confirmText || 'Confirm').slice(0, 20)
    }
  ];

  if (options.cancelText !== null) {
    buttons.push({
      type: 'quick_reply',
      id: `cancel:${options.token}`,
      text: String(options.cancelText || 'Cancel').slice(0, 20)
    });
  }

  return sock.sendMessage(
    sender,
    {
      interactive: {
        body,
        footer: footer || undefined,
        ...(options.header ? { header: options.header } : {}),
        nativeFlow: { buttons }
      }
    },
    { quoted: msg }
  );
}

async function handleResponse(sock, msg, sender, userJid, response) {
  const parsed = parseId(response && response.id);
  if (!parsed) return false;

  const action = take(sender, userJid, parsed.token);

  if (!action) {
    await replies.plainReply(
      sock,
      msg,
      sender,
      '✗ This confirmation expired. Run the command again.'
    );
    return true;
  }

  if (parsed.decision === 'cancel') {
    if (typeof action.onCancel === 'function') {
      await action.onCancel({ sock, msg, sender, userJid });
    } else {
      await replies.plainReply(sock, msg, sender, 'Cancelled.');
    }
    return true;
  }

  await action.onConfirm({ sock, msg, sender, userJid });
  return true;
}

module.exports = {
  create,
  discard,
  prompt,
  handleResponse
};
