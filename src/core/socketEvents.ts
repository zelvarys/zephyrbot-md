const { Boom } = require('@hapi/boom');
const {
  DisconnectReason,
  getStatusMention,
  isGroupStatusMessage
} = require('@whiskeysockets/baileys');
const config = require('../config');
const messageRouter = require('../routing/messageRouter');
const state = require('../utils/stateHelpers');
const groupSettings = require('../models/groupSettingsModel');
const botState = require('../models/botStateModel');
const groupHelpers = require('../utils/groupHelpers');
const { extractText } = require('../utils/messageHelpers');
const groupModeration = require('../services/groupModeration');
const viewOnceStore = require('../services/media/viewOnceStore');
const contactNameModel = require('../models/contactNameModel');

const PAIRING_CODE_TTL_MS = 55000;
const PAIRING_RETRY_MS = 5000;
const PAIRING_READY_DELAY_MS = 5000;
const PRESENCE_REFRESH_MS = 8000;

let presenceTimer: NodeJS.Timeout | null = null;
let presenceRunning = false;
let lastPresenceType: string | null = null;
let lastPresenceTargets = new Set<string>();
let presenceSequence = 0;
const activePresenceChats = new Set<string>();

// Wires all socket-level events.

function rememberContacts(contacts) {
  contactNameModel.rememberContacts(contacts);
}

function rememberPushName(key, pushName) {
  if (!key || !pushName || key.fromMe) return;

  const senderJid = key.participant || key.remoteJid;
  if (!senderJid || /@(?:g\.us|broadcast|newsletter)$/i.test(senderJid)) return;

  const senderAlt = key.participantAlt || key.remoteJidAlt;
  contactNameModel.rememberContact({
    id: senderJid,
    phoneNumber: senderAlt,
    lid: senderAlt,
    notify: pushName
  });
}

function handleHistorySync(payload) {
  if (!payload) return;

  if (Array.isArray(payload.contacts)) {
    rememberContacts(payload.contacts);
  }

  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      if (!msg?.key || !msg.pushName) continue;
      rememberPushName(msg.key, msg.pushName);
    }
  }
}

function attach(sock, bot, saveCreds) {
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => handleConnectionUpdate(sock, bot, update, saveCreds));
  sock.ev.on('messages.upsert', (payload) => handleMessagesUpsert(sock, bot, payload));
  sock.ev.on('contacts.upsert', rememberContacts);
  sock.ev.on('contacts.update', rememberContacts);
  sock.ev.on('messaging-history.set', handleHistorySync);
  sock.ev.on('presence.update', handlePresenceUpdate);
  sock.ev.on('call', (calls) => handleCalls(sock, calls));
  sock.ev.on('group-participants.update', (update) =>
    handleGroupParticipantsUpdate(sock, bot, update)
  );

  if (global.alwaysOnlineTimer) clearInterval(global.alwaysOnlineTimer);

  global.alwaysOnlineTimer = setInterval(() => {
    if (botState.getFlag('alwaysonline') && bot.isConnected) {
      sock.sendPresenceUpdate('available').catch(() => {});
    }
  }, 60000);

  startPresenceLoop(sock, bot);
}

function presenceType() {
  const recording = botState.getFlag('autorecording');
  const typing = botState.getFlag('autotyping');

  if (recording && typing) {
    presenceSequence += 1;
    return presenceSequence % 2 === 0 ? 'recording' : 'composing';
  }

  if (recording) return 'recording';
  if (typing) return 'composing';
  return null;
}

function presenceTargets() {
  const targets = new Set<string>();

  for (const jid of Object.keys(global.groupData || {})) targets.add(jid);
  for (const jid of Object.keys(global.userData || {})) targets.add(jid);
  for (const jid of activePresenceChats) targets.add(jid);

  return [...targets].filter((jid) => /@(g\.us|s\.whatsapp\.net|lid)$/.test(jid));
}

async function syncPresence(sock, bot) {
  if (presenceRunning || !bot.isConnected) return;

  presenceRunning = true;

  try {
    const type = presenceType();

    if (!type) {
      if (lastPresenceType) {
        await Promise.allSettled(
          [...lastPresenceTargets].map((jid) =>
            sock.sendPresenceUpdate('paused', jid)
          )
        );
        lastPresenceType = null;
        lastPresenceTargets = new Set();
      }
      return;
    }

    const targets = presenceTargets();

    if (targets.length === 0) return;

    await Promise.allSettled(
      targets.map((jid) => sock.sendPresenceUpdate(type, jid))
    );

    lastPresenceType = type;
    lastPresenceTargets = new Set(targets);
  } finally {
    presenceRunning = false;
  }
}

function startPresenceLoop(sock, bot) {
  if (presenceTimer) clearInterval(presenceTimer);

  presenceRunning = false;
  lastPresenceType = null;
  lastPresenceTargets = new Set();

  syncPresence(sock, bot).catch(() => {});

  presenceTimer = setInterval(() => {
    syncPresence(sock, bot).catch(() => {});
  }, PRESENCE_REFRESH_MS);
}

async function handleCalls(sock, calls) {
  if (!global.anticall || !Array.isArray(calls)) return;

  for (const call of calls) {
    if (call.status !== 'offer') continue;

    try {
      await sock.rejectCall(call.id, call.from);
    } catch (err) {
      // Call may already be gone.
    }
  }
}

function handlePresenceUpdate(update) {
  if (!update || !update.presences) return;

  for (const [jid, presence] of Object.entries(update.presences as Record<string, any>)) {
    global.presences[jid] = {
      ...(global.presences[jid] || {}),
      ...(presence as Record<string, any>),
      updatedAt: Date.now()
    };
  }
}

async function handleGroupParticipantsUpdate(sock, bot, update) {
  if (!update || !update.id || !Array.isArray(update.participants)) return;

  const action = update.action;
  if (action !== 'add' && action !== 'remove') return;

  const settings = groupSettings.get(update.id);
  const entry = action === 'add' ? settings.welcome : settings.goodbye;

  if (!entry || entry.enabled !== true) return;

  const botNumber = groupHelpers.normalizeJid(bot.botUserId || '');
  const participants = update.participants.filter(
    (jid) => groupHelpers.normalizeJid(jid) !== botNumber
  );

  if (participants.length === 0) return;

  const metadata = await groupHelpers.getMetadata(sock, update.id).catch(() => null);
  const subject = metadata?.subject || global.groupData[update.id]?.name || 'this group';
  const count = metadata?.participants?.length ?? '';
  const labels = participants.map((jid) => `@${groupHelpers.normalizeJid(jid)}`).join(', ');

  const fallback = action === 'add'
    ? 'Welcome {user} to *{group}*!'
    : 'Goodbye {user}.';

  let text = String(entry.text || fallback)
    .replace(/{user}/g, labels)
    .replace(/{group}/g, subject)
    .replace(/{count}/g, String(count));

  if (!String(entry.text || fallback).includes('{user}')) {
    text += `\n\n${labels}`;
  }

  try {
    await sock.sendMessage(update.id, { text, mentions: participants });
  } catch (err) {
    console.error('Welcome/goodbye send failed:', (err as Error).message);
  }
}

function clearPairingTimer(bot) {
  if (bot.pairingTimer) {
    clearTimeout(bot.pairingTimer);
    bot.pairingTimer = null;
  }
}

async function handleConnectionUpdate(sock, bot, update, saveCreds) {
  if (bot.sock !== sock) return;

  const { connection, lastDisconnect, qr } = update;

  if (connection === 'connecting') {
    console.log(`🔗 Socket connecting (registered: ${sock.authState.creds.registered})`);
  }

  if (qr && !sock.authState.creds.registered && !bot.pairingRequested) {
    await requestPairing(sock, bot);
    return;
  }

  if (connection === 'open') {
    onConnectionOpen(sock, bot);
    return;
  }

  if (connection === 'close') {
    handleConnectionClose(sock, bot, lastDisconnect, saveCreds);
  }
}

function ensureBotSudo(sock) {
  const id = groupHelpers.normalizeJid(sock.user?.id || '');
  if (!id) return;

  const sudoUsers = Array.isArray(global.sudoUsers) ? global.sudoUsers : [];
  if (sudoUsers.some((jid: string) => groupHelpers.normalizeJid(jid) === id)) return;

  global.sudoUsers = [...sudoUsers, `${id}@s.whatsapp.net`];
  botState.save();
}

function onConnectionOpen(sock, bot) {
  clearPairingTimer(bot);
  bot.isConnected = true;
  bot.onlineSince = Date.now();
  bot.botUserId = sock.user?.id;
  bot.pairingRequested = true;
  bot.pairingCodeShown = true;
  bot.reconnectAttempts = 0;

  ensureBotSudo(sock);

  try {
    const lid = sock.authState?.creds?.me?.lid;
    if (lid) bot.botLid = lid.split(':')[0].split('@')[0];
  } catch (err) {
    // Non-fatal
  }

  try {
    const me = sock.authState?.creds?.me;
    const ownId = sock.user?.id || me?.id;
    const ownLid = sock.user?.lid || me?.lid;
    const ownName = sock.user?.name || me?.name;
    if (ownId && ownName) {
      contactNameModel.rememberContact({ id: ownId, lid: ownLid, notify: ownName });
    }
  } catch (err) {
    // Non-fatal
  }

  console.log(`\n✓ ${config.botName} is CONNECTED and ready!`);
  console.log(`Bot User ID: ${bot.botUserId}`);
  console.log(`Bot LID: ${bot.botLid || 'not yet available'}`);
  console.log(`Total users: ${Object.keys(global.userData).length}`);
  console.log(`Online at: ${new Date(bot.onlineSince).toLocaleTimeString()}`);

  setTimeout(() => {
    sendOnlineNotification(sock).catch((err) => {
      console.error('Online notification failed:', (err as Error).message);
    });
  }, 30000);
}

function handleConnectionClose(sock, bot, lastDisconnect, saveCreds) {
  if (bot.sock !== sock) return;

  clearPairingTimer(bot);

  const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
  const isLoggedOut = statusCode === DisconnectReason.loggedOut;
  const isRestartRequired = statusCode === DisconnectReason.restartRequired;
  const isConnectionReplaced = statusCode === DisconnectReason.connectionReplaced;
  const label = isRestartRequired
    ? 'restart required'
    : isLoggedOut
      ? 'logged out'
      : isConnectionReplaced
        ? 'connection replaced'
        : 'other';

  console.log(`🔌 Closed. Status: ${statusCode} (${label})`);

  if (isLoggedOut) {
    console.log('❌ Logged out. Delete ./auth_info and restart to re-pair.');
    process.exit(1);
    return;
  }

  bot.isConnected = false;
  bot.onlineSince = null;
  bot.botUserId = null;
  bot.pairingRequested = false;
  bot.pairingCodeShown = false;

  const alreadyRegistered = sock.authState.creds.registered;

  if (!alreadyRegistered) {
    const creds = sock.authState?.creds;
    if (creds?.me || creds?.pairingCode) {
      delete creds.me;
      delete creds.pairingCode;
      Promise.resolve(saveCreds()).catch(() => {});
    }
    console.log('🔄 Reconnecting to request a new pairing code...');
    setTimeout(() => bot.connect(), 3000);
    return;
  }

  if (isConnectionReplaced) {
    console.log('⚠️ Another process or WhatsApp session replaced this connection.');
    setTimeout(() => bot.connect(), 10000);
    return;
  }

  bot.reconnectAttempts++;
  const delay = isRestartRequired
    ? 3000
    : Math.min(5000 + bot.reconnectAttempts * 2000, 30000);

  console.log(`🔄 Reconnecting in ${delay / 1000}s...`);
  setTimeout(() => bot.connect(), delay);
}

async function requestPairing(sock, bot) {
  if (bot.pairingRequested || bot.sock !== sock) return;
  bot.pairingRequested = true;
  clearPairingTimer(bot);

  try {
    if (!bot.phoneNumber) {
      bot.phoneNumber = await askPhoneNumber();
      if (!bot.phoneNumber || bot.phoneNumber.length < 8) {
        console.error('❌ Invalid phone number. Restart the bot.');
        process.exit(1);
      }
    }

    console.log(`⏳ Waiting for the pairing socket to be ready...`);
    await new Promise((resolve) => setTimeout(resolve, PAIRING_READY_DELAY_MS));

    if (bot.sock !== sock || sock.authState.creds.registered) return;

    console.log(`⏳ Requesting pairing code for ${bot.phoneNumber}...`);

    const code = await sock.requestPairingCode(bot.phoneNumber);
    if (bot.sock !== sock) return;

    const formatted = code?.match(/.{1,4}/g)?.join('-') || code;

    console.log('\n════════════════════════════════');
    console.log(`   Your Pairing Code: ${formatted}`);
    console.log('════════════════════════════════');
    console.log('1. Open WhatsApp on your phone');
    console.log('2. Settings → Linked Devices → Link a Device');
    console.log('3. Tap "Link with phone number instead"');
    console.log('4. Enter the code above');
    console.log('The code expires in 55 seconds.\n');

    bot.pairingCodeShown = true;
    bot.pairingTimer = setTimeout(() => {
      bot.pairingTimer = null;
      if (bot.sock !== sock || sock.authState.creds.registered) return;

      console.log('\n⌛ Pairing code expired. Requesting a new code...');
      bot.pairingRequested = false;
      bot.pairingCodeShown = false;
      requestPairing(sock, bot);
    }, PAIRING_CODE_TTL_MS);
  } catch (err) {
    if (bot.sock !== sock) return;

    console.error('❌ Pairing request failed:', (err as Error).message || err);
    bot.pairingRequested = false;
    bot.pairingCodeShown = false;

    const ws = sock.ws;
    if (ws && !ws.isClosed && !ws.isClosing) {
      console.log(`🔄 Retrying pairing in ${PAIRING_RETRY_MS / 1000}s...`);
      bot.pairingTimer = setTimeout(() => {
        bot.pairingTimer = null;
        requestPairing(sock, bot);
      }, PAIRING_RETRY_MS);
    }
  }
}

function askPhoneNumber() {
  return Promise.resolve(String(config.botNumber || '').replace(/\D/g, ''));
}

async function sendOnlineNotification(sock) {
  const targets = [];

  if (config.ownerLid) {
    const lid = String(config.ownerLid).split('@')[0].split(':')[0];
    targets.push(`${lid}@lid`);
  }

  if (config.ownerNumber) {
    const number = String(config.ownerNumber).replace(/\D/g, '');
    targets.push(`${number}@s.whatsapp.net`);
  }

  for (const ownerJid of targets) {
    const sent = await sock.sendMessage(ownerJid, {
      text: `✓ ${config.botName} is now ONLINE!`
    });
    if (sent) return;
  }
}

const processedMessageIds = new Set<string>();
const MAX_PROCESSED_MESSAGE_IDS = 1000;

function rememberProcessedMessageId(id: string) {
  processedMessageIds.add(id);

  if (processedMessageIds.size > MAX_PROCESSED_MESSAGE_IDS) {
    const oldest = processedMessageIds.values().next().value;
    if (oldest) processedMessageIds.delete(oldest);
  }
}

async function markStatusRead(sock, key) {
  if (!key || !key.remoteJid || !key.id) return;

  try {
    if (typeof sock.sendReceipt === 'function') {
      await sock.sendReceipt(key.remoteJid, key.participant, [key.id], 'read', 'status');
    } else if (typeof sock.readMessages === 'function') {
      await sock.readMessages([key]);
    }
  } catch (err) {
    // Status viewing is best-effort.
  }
}

function isCommandMessage(msg: any): boolean {
  const text = extractText(msg?.message).trim();
  return Boolean(text) && text.startsWith(config.prefix);
}

async function handleMessagesUpsert(sock, bot, payload) {
  const messages = payload?.messages || [];
  const type = payload?.type;

  if (messages.length === 0) return;

  let processed = 0;
  let skipped = 0;

  for (const msg of messages) {
    if (!msg?.message || !msg.key) {
      skipped++;
      continue;
    }

    if (msg.pushName) {
      rememberPushName(msg.key, msg.pushName);
    }

    if (msg.key.remoteJid !== 'status@broadcast') {
      viewOnceStore.remember(msg);
    }

    if (msg.key.fromMe && !isCommandMessage(msg)) {
      skipped++;
      continue;
    }

    if (msg.key.remoteJid === 'status@broadcast') {
      if (botState.getFlag('autostatus')) {
        await markStatusRead(sock, msg.key);
      }
      continue;
    }

    const statusMention = getStatusMention(msg.message);

    if (statusMention?.statusId) {
      if (botState.getFlag('autostatus')) {
        const statusKey = statusMention.statusKey || {};
        await markStatusRead(sock, {
          remoteJid: statusKey.remoteJid || 'status@broadcast',
          id: statusMention.statusId,
          participant:
            statusKey.participant ||
            msg.key.participant ||
            (msg.key.remoteJid?.endsWith('@g.us') ? undefined : msg.key.remoteJid)
        });
      }
      continue;
    }

    if (isGroupStatusMessage(msg)) {
      if (botState.getFlag('autostatus')) {
        await markStatusRead(sock, msg.key);
      }
      continue;
    }

    if (!messageSentWhileOnline(msg, bot, type)) {
      skipped++;
      continue;
    }

    activePresenceChats.add(msg.key.remoteJid);

    if (activePresenceChats.size > 200) {
      const oldest = activePresenceChats.values().next().value;
      if (oldest) activePresenceChats.delete(oldest);
    }

    const presence = presenceType();

    if (presence && typeof sock.sendPresenceUpdate === 'function') {
      sock.sendPresenceUpdate(presence, msg.key.remoteJid).catch(() => {});
    }

    if (msg.key.id && processedMessageIds.has(msg.key.id)) {
      skipped++;
      continue;
    }

    if (msg.key.id) rememberProcessedMessageId(msg.key.id);

    bot.stats.messagesReceived++;

    try {
      await messageRouter.routeMessage(sock, bot, msg, bot.stats);
      processed++;
    } catch (err) {
      console.error('Message processing error:', (err as Error).message);
    }
  }

  if (process.env.DEBUG === 'true') {
    console.log(
      `📩 upsert type=${type || 'unknown'} count=${messages.length} ` +
      `processed=${processed} skipped=${skipped}`
    );
  }
}

function messageTimestampMs(value) {
  if (!value) return null;
  if (typeof value === 'number') return value * 1000;
  if (typeof value.toNumber === 'function') return value.toNumber() * 1000;
  if (typeof value.low === 'number') {
    return (value.high * 4294967296 + value.low) * 1000;
  }
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric * 1000 : null;
}

function messageSentWhileOnline(msg, bot, upsertType) {
  if (upsertType === 'notify') return true;

  const timestamp = messageTimestampMs(msg.messageTimestamp);
  if (!timestamp || !bot.onlineSince) return true;
  return timestamp >= bot.onlineSince - 10000;
}

module.exports = { attach };
export {};
