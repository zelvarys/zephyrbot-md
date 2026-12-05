const { Boom } = require('@hapi/boom');
const { DisconnectReason } = require('@whiskeysockets/baileys');
const readline = require('readline');
const config = require('../config');
const messageRouter = require('../routing/messageRouter');
const state = require('../utils/stateHelpers');
const groupSettings = require('../models/groupSettingsModel');
const botState = require('../models/botStateModel');
const groupHelpers = require('../utils/groupHelpers');
const groupModeration = require('../services/groupModeration');

// Wires all socket-level events.

function attach(sock, bot, saveCreds) {
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (update) => handleConnectionUpdate(sock, bot, update));
  sock.ev.on('messages.upsert', (payload) => handleMessagesUpsert(sock, bot, payload));
  sock.ev.on('messages.update', (updates) => handleMessagesUpdate(sock, updates));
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

  if (settings.events === false) return;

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

async function handleConnectionUpdate(sock, bot, update) {
  const { connection, lastDisconnect } = update;

  if (connection === 'connecting') {
    const registered = sock.authState.creds.registered;
    console.log(`🔗 Socket connecting (registered: ${registered})`);

    if (!registered && !bot.pairingRequested) {
      await requestPairing(sock, bot);
    }
    return;
  }

  if (connection === 'open') {
    onConnectionOpen(sock, bot);
    return;
  }

  if (connection === 'close') {
    handleConnectionClose(sock, bot, lastDisconnect);
  }
}

function onConnectionOpen(sock, bot) {
  bot.isConnected = true;
  bot.onlineSince = Date.now();
  bot.botUserId = sock.user?.id;
  bot.pairingRequested = true;
  bot.pairingCodeShown = true;
  bot.reconnectAttempts = 0;

  try {
    const lid = sock.authState?.creds?.me?.lid;
    if (lid) bot.botLid = lid.split(':')[0].split('@')[0];
  } catch (err) {
    // Non-fatal
  }

  console.log(`\n✅ ${config.botName} is CONNECTED and ready!`);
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

function handleConnectionClose(sock, bot, lastDisconnect) {
  const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
  const isLoggedOut = statusCode === DisconnectReason.loggedOut;
  const isRestartRequired = statusCode === DisconnectReason.restartRequired;

  console.log(`🔌 Closed. Status: ${statusCode} (${isRestartRequired ? 'restart required' : isLoggedOut ? 'logged out' : 'other'})`);

  if (isLoggedOut) {
    console.log('❌ Logged out. Delete ./auth_info and restart to re-pair.');
    process.exit(1);
    return;
  }

  bot.isConnected = false;
  bot.onlineSince = null;
  bot.botUserId = null;

  const alreadyRegistered = sock.authState.creds.registered;

  if (!alreadyRegistered && bot.pairingCodeShown) {
    console.log('🔄 Reconnecting (waiting for pairing code)...');
    setTimeout(() => bot.connect(), 3000);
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
  if (bot.pairingRequested) return;
  bot.pairingRequested = true;

  try {
    if (!bot.phoneNumber) {
      bot.phoneNumber = await askPhoneNumber();
      if (!bot.phoneNumber || bot.phoneNumber.length < 8) {
        console.error('❌ Invalid phone number. Restart the bot.');
        process.exit(1);
      }
    }

    console.log(`⏳ Requesting pairing code for ${bot.phoneNumber}...`);
    const code = await sock.requestPairingCode(bot.phoneNumber);
    const formatted = code?.match(/.{1,4}/g)?.join('-') || code;

    console.log('\n════════════════════════════════');
    console.log(`   Your Pairing Code: ${formatted}`);
    console.log('════════════════════════════════');
    console.log('1. Open WhatsApp on your phone');
    console.log('2. Settings → Linked Devices → Link a Device');
    console.log('3. Tap "Link with phone number instead"');
    console.log('4. Enter the code above\n');

    bot.pairingCodeShown = true;
  } catch (err) {
    console.error('❌ Pairing request failed:', (err as Error).message);
    bot.pairingRequested = false;
  }
}

function askPhoneNumber() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    rl.question('Enter phone number (digits only, with country code):\n', (answer) => {
      rl.close();
      resolve(answer.replace(/\D/g, ''));
    });
  });
}

async function sendOnlineNotification(sock) {
  if (!config.ownerNumber) return;
  const ownerJid = config.ownerNumber.replace(/\D/g, '') + '@s.whatsapp.net';
  await sock.sendMessage(ownerJid, {
    text: `🎭 ${config.botName} is now ONLINE!`
  });
}

async function handleMessagesUpsert(sock, bot, { messages }) {
  const msg = messages[0];

  if (process.env.DEBUG === 'true') {
    console.log(
      `📩 upsert count=${messages.length} id=${msg?.key?.id} ` +
      `fromMe=${msg?.key?.fromMe} jid=${msg?.key?.remoteJid} ` +
      `type=${msg?.message ? Object.keys(msg.message)[0] : 'none'}`
    );
  }

  if (!msg.message || msg.key.fromMe) return;

  if (msg.key.remoteJid === 'status@broadcast') {
    if (botState.getFlag('autostatus') && typeof sock.readMessages === 'function') {
      try {
        await sock.readMessages([msg.key]);
      } catch (err) {
        // Status viewing is best-effort.
      }
    }
    return;
  }

  if (!messageSentWhileOnline(msg, bot)) {
    if (process.env.DEBUG === 'true') {
      console.log(
        `⏭️ skipping message older than onlineSince: ` +
        `ts=${msg.messageTimestamp} onlineSince=${bot.onlineSince}`
      );
    }
    return;
  }

  bot.stats.messagesReceived++;

  groupModeration.remember(msg);

  try {
    await messageRouter.routeMessage(sock, bot, msg, bot.stats);
  } catch (err) {
    console.error('Message processing error:', (err as Error).message);
  }
}

async function handleMessagesUpdate(sock, updates) {
  if (!Array.isArray(updates)) return;

  for (const update of updates) {
    try {
      await groupModeration.handleMessageUpdate(sock, update);
    } catch (err) {
      console.error('Message update handling failed:', (err as Error).message);
    }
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

function messageSentWhileOnline(msg, bot) {
  const timestamp = messageTimestampMs(msg.messageTimestamp);
  if (!timestamp || !bot.onlineSince) return true;
  return timestamp >= bot.onlineSince - 10000;
}

module.exports = { attach };
export {};
