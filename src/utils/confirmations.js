const crypto = require('crypto');
const replies = require('./replyHelpers');
const reactions = require('./messageReactions');

const TTL_MS = 10 * 60 * 1000;
const pending = new Map();

function prune() {
  const now = Date.now();
  for (const [token, entry] of pending.entries()) {
    if (entry.expiresAt <= now) pending.delete(token);
  }
}

function create(chatJid, userJid, action) {
  prune();
  const token = crypto.randomBytes(8).toString('hex');
  pending.set(token, {
    token,
    chatJid,
    userJid,
    action,
    expiresAt: Date.now() + TTL_MS
  });
  return token;
}

function discard(chatJid, userJid) {
  for (const [token, entry] of pending.entries()) {
    if (entry.chatJid === chatJid && entry.userJid === userJid) {
      pending.delete(token);
    }
  }
}

function getEntry(chatJid, token) {
  prune();
  const entry = pending.get(token);
  if (!entry || entry.chatJid !== chatJid) return null;
  return entry;
}

async function checkScope(action, context) {
  if (!action) return { ok: true };

  if (action.command) {
    const registry = require('../core/commandRegistry');
    const permissions = require('../core/permissions');
    let command = registry.get(action.command);

    if (!command) {
      registry.loadAll();
      command = registry.get(action.command);
    }

    if (command) {
      const access = await permissions.authorize(command, {
        sock: context.sock,
        sender: context.sender,
        userJid: context.userJid,
        isGroup: String(context.sender || '').endsWith('@g.us'),
        bot: global.botInstance
      });

      if (!access.ok) return access;
    }
  }

  if (typeof action.authorize === 'function') {
    const access = await action.authorize(context);
    if (access && access.ok === false) return access;
  }

  return { ok: true };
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

  const entry = getEntry(sender, parsed.token);

  if (!entry) {
    await replies.plainReply(
      sock,
      msg,
      sender,
      '✗ This confirmation expired. Run the command again.'
    );
    return true;
  }

  const access = await checkScope(entry.action, { sock, msg, sender, userJid });

  if (!access.ok) {
    await replies.plainReply(
      sock,
      msg,
      sender,
      access.message || replies.noPermission()
    );
    return true;
  }

  if (entry.userJid !== userJid) {
    await replies.plainReply(
      sock,
      msg,
      sender,
      '✗ This confirmation expired. Run the command again.'
    );
    return true;
  }

  pending.delete(parsed.token);
  const action = entry.action;

  if (parsed.decision === 'cancel') {
    if (typeof action.onCancel === 'function') {
      await action.onCancel({ sock, msg, sender, userJid });
    } else {
      await replies.plainReply(sock, msg, sender, 'Cancelled.');
    }
    return true;
  }

  await reactions.applyReaction(sock, sender, msg.key, '⏳️');

  try {
    await action.onConfirm({ sock, msg, sender, userJid });
  } finally {
    await reactions.removeReaction(sock, sender, msg.key);
  }
  return true;
}

module.exports = {
  create,
  discard,
  prompt,
  handleResponse
};
