const fs = require('fs');
const path = require('path');
const { Boom } = require('@hapi/boom');
const { DisconnectReason } = require('@whiskeysockets/baileys');
const config = require('../config');
const socketConnection = require('../core/socketConnection');
const messageRouter = require('../routing/messageRouter');
const botState = require('../models/botStateModel');
const state = require('../utils/stateHelpers');
const { extractText } = require('../utils/messageHelpers');
const { normalizeJid } = require('../utils/groupHelpers');
const viewOnceStore = require('./media/viewOnceStore');

const ROOT_DIR = path.resolve(process.cwd(), 'auth_pairs');
const CODE_TTL_MS = 55000;
const QR_READY_DELAY_MS = 5000;
const QR_TIMEOUT_MS = 25000;
const UNLINKED_TIMEOUT_MS = 120000;

const sessions = new Map<string, PairSession>();
let loaded = false;

function ensureRoot() {
  if (!fs.existsSync(ROOT_DIR)) fs.mkdirSync(ROOT_DIR, { recursive: true });
}

function normalizeNumber(value: any): string {
  const raw = String(value || '').split('@')[0].split(':')[0];
  return raw.replace(/\D/g, '');
}

function ensureSudo(number: string) {
  const id = normalizeNumber(number);
  if (!id) return;

  const sudoUsers = Array.isArray(global.sudoUsers) ? global.sudoUsers : [];
  if (sudoUsers.some((jid: string) => normalizeJid(jid) === id)) return;

  global.sudoUsers = [...sudoUsers, `${id}@s.whatsapp.net`];
  botState.save();
  console.log(`✓ Added paired number +${id} to sudo.`);
}

function formatCode(code: string): string {
  return String(code || '').match(/.{1,4}/g)?.join('-') || String(code || '');
}

function isCommandMessage(msg: any): boolean {
  const text = extractText(msg?.message).trim();
  return Boolean(text) && text.startsWith(config.prefix);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class PairSession {
  number: string;
  dir: string;
  sock: any;
  registered: boolean;
  isConnected: boolean;
  onlineSince: number | null;
  botUserId: string | null;
  botLid: string | null;
  stats: any;
  closed: boolean;
  reconnectAttempts: number;
  qrSeen: boolean;
  qrWaiters: Array<() => void>;
  reconnectTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
  seenMessages: Set<string>;

  constructor(number: string, dir: string) {
    this.number = number;
    this.dir = dir;
    this.sock = null;
    this.registered = false;
    this.isConnected = false;
    this.onlineSince = null;
    this.botUserId = null;
    this.botLid = null;
    this.stats = global.botStats;
    this.closed = false;
    this.reconnectAttempts = 0;
    this.qrSeen = false;
    this.qrWaiters = [];
    this.reconnectTimer = null;
    this.cleanupTimer = null;
    this.seenMessages = new Set();
  }

  async start() {
    if (this.closed) return;

    if (this.sock) {
      try {
        this.sock.ev?.removeAllListeners?.('connection.update');
        this.sock.ev?.removeAllListeners?.('messages.upsert');
        this.sock.ev?.removeAllListeners?.('creds.update');
        this.sock.end?.(undefined);
      } catch (err) {}
    }

    this.qrSeen = false;

    const { sock, saveCreds } = await socketConnection.createSocket(this.dir);
    if (this.closed) {
      try { sock.end(undefined); } catch (err) {}
      return;
    }

    this.sock = sock;
    this.registered = Boolean(sock.authState.creds.registered);
    this.wrapSendMessage(sock);

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', (update: any) => this.handleConnectionUpdate(update));
    sock.ev.on('messages.upsert', (payload: any) => {
      this.handleMessages(payload).catch((err: Error) => {
        console.error(`Paired session ${this.number} message error:`, err.message);
      });
    });
  }

  wrapSendMessage(sock: any) {
    const original = sock.sendMessage.bind(sock);

    sock.sendMessage = async (jid: string, content: any, options: any = {}) => {
      try {
        const sent = await original(jid, content, options);
        const isMutation =
          content &&
          typeof content === 'object' &&
          ('delete' in content ||
            'edit' in content ||
            'react' in content ||
            'pin' in content ||
            'pollUpdate' in content);

        if (!isMutation && sent?.key?.id) {
          state.trackBotMessage(sent.key.id, jid);
        }

        return sent;
      } catch (err) {
        console.error('Paired session send error:', (err as Error).message);
        return null;
      }
    };
  }

  handleConnectionUpdate(update: any) {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      this.qrSeen = true;
      const waiters = this.qrWaiters;
      this.qrWaiters = [];
      for (const resolve of waiters) resolve();
    }

    if (connection === 'open') {
      this.isConnected = true;
      this.onlineSince = Date.now();
      this.registered = true;
      this.botUserId = this.sock?.user?.id || null;
      this.botLid = this.sock?.user?.lid?.split(':')[0]?.split('@')[0] || null;
      this.reconnectAttempts = 0;
      this.clearCleanup();
      ensureSudo(this.number);

      console.log(`✅ Paired session connected: +${this.number}`);
      return;
    }

    if (connection === 'close') {
      this.handleConnectionClose(lastDisconnect);
    }
  }

  handleConnectionClose(lastDisconnect: any) {
    if (this.closed) return;

    this.isConnected = false;
    this.onlineSince = null;

    const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;

    if (statusCode === DisconnectReason.loggedOut) {
      console.log(`❌ Paired session logged out: +${this.number}`);
      this.dispose(true);
      return;
    }

    if (!this.registered) {
      this.scheduleReconnect();
      return;
    }

    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;

    this.reconnectAttempts++;
    const delay = Math.min(5000 + this.reconnectAttempts * 2000, 30000);

    console.log(`🔄 Reconnecting paired session +${this.number} in ${delay / 1000}s...`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.start().catch((err: Error) => {
        console.error(`Paired session +${this.number} reconnect failed:`, err.message);
        this.scheduleReconnect();
      });
    }, delay);
  }

  async waitForQr() {
    if (this.qrSeen) return;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.qrWaiters = this.qrWaiters.filter((waiter) => waiter !== done);
        reject(new Error('The pairing socket did not become ready.'));
      }, QR_TIMEOUT_MS);

      this.qrWaiters.push(done);
    });
  }

  async requestCode() {
    if (this.registered) throw new Error('That number is already paired.');

    await this.waitForQr();
    await sleep(QR_READY_DELAY_MS);

    if (this.closed || !this.sock) throw new Error('The pairing socket closed.');
    if (this.sock.authState.creds.registered) throw new Error('That number is already paired.');

    const code = await this.sock.requestPairingCode(this.number);
    this.armCleanup();

    return {
      code: String(code || ''),
      formatted: formatCode(code),
      expiresAt: Date.now() + CODE_TTL_MS,
      ttlMs: CODE_TTL_MS
    };
  }

  armCleanup() {
    this.clearCleanup();
    this.cleanupTimer = setTimeout(() => {
      this.cleanupTimer = null;
      if (!this.isConnected) {
        console.log(`⌛ Pairing session expired: +${this.number}`);
        this.dispose(true);
      }
    }, UNLINKED_TIMEOUT_MS);
  }

  clearCleanup() {
    if (!this.cleanupTimer) return;
    clearTimeout(this.cleanupTimer);
    this.cleanupTimer = null;
  }

  async handleMessages(payload: any) {
    if (payload?.type !== 'notify') return;

    for (const msg of payload.messages || []) {
      if (!msg?.message || !msg.key) continue;
      if (msg.key.remoteJid === 'status@broadcast') continue;

      viewOnceStore.remember(msg);

      if (msg.key.fromMe && !isCommandMessage(msg)) continue;

      const id = msg.key.id;
      if (id) {
        if (this.seenMessages.has(id)) continue;
        this.seenMessages.add(id);
        if (this.seenMessages.size > 500) {
          const first = this.seenMessages.values().next().value;
          if (first) this.seenMessages.delete(first);
        }
      }

      try {
        await messageRouter.routeMessage(this.sock, this, msg, this.stats);
      } catch (err) {
        console.error(`Paired session ${this.number} route error:`, (err as Error).message);
      }
    }
  }

  dispose(removeDir = false) {
    if (this.closed) return;
    this.closed = true;
    this.isConnected = false;
    this.onlineSince = null;

    this.clearCleanup();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    sessions.delete(this.number);

    try {
      this.sock?.ev?.removeAllListeners?.('connection.update');
      this.sock?.ev?.removeAllListeners?.('messages.upsert');
      this.sock?.ev?.removeAllListeners?.('creds.update');
      this.sock?.end?.(undefined);
    } catch (err) {}

    if (removeDir) {
      try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch (err) {}
    }
  }
}

function readRegisteredNumber(dir: string): string {
  const credsPath = path.join(dir, 'creds.json');
  if (!fs.existsSync(credsPath)) return '';

  try {
    const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
    if (!creds.registered) return '';
    return normalizeNumber(creds.me?.id);
  } catch (err) {
    return '';
  }
}

function loadAll() {
  if (loaded) return;
  loaded = true;
  ensureRoot();

  for (const entry of fs.readdirSync(ROOT_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;

    const dir = path.join(ROOT_DIR, entry.name);
    const registeredNumber = readRegisteredNumber(dir);

    if (!registeredNumber) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {}
      continue;
    }

    const number = normalizeNumber(entry.name) || registeredNumber;
    if (sessions.has(number)) continue;

    ensureSudo(number);

    const session = new PairSession(number, dir);
    sessions.set(number, session);
    session.start().catch((err: Error) => {
      console.error(`Failed to resume paired session +${number}:`, err.message);
      session.dispose(false);
    });
  }
}

async function createPairingCode(input: any) {
  ensureRoot();

  const number = normalizeNumber(input);
  if (number.length < 7 || number.length > 15) {
    throw new Error('Use a valid phone number with country code.');
  }

  const existing = sessions.get(number);
  if (existing) {
    if (existing.registered || existing.isConnected) {
      throw new Error('That number is already paired with this bot.');
    }
    existing.dispose(true);
  }

  const dir = path.join(ROOT_DIR, number);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) {}

  const session = new PairSession(number, dir);
  sessions.set(number, session);

  try {
    await session.start();
    return await session.requestCode();
  } catch (err) {
    session.dispose(true);
    throw err;
  }
}

module.exports = {
  createPairingCode,
  loadAll,
  formatCode,
  normalizeNumber
};
export {};
