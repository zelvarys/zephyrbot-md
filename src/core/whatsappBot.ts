const fs = require('fs');
const config = require('../config');
const socketConnection = require('./socketConnection');
const socketEvents = require('./socketEvents');
const pairingSessions = require('../services/pairingSessions');
const userModel = require('../models/userModel');
const economyModel = require('../models/economyModel');
const botState = require('../models/botStateModel');
const groupSettings = require('../models/groupSettingsModel');
const contactNameModel = require('../models/contactNameModel');
const housekeeping = require('../utils/housekeepingTasks');
const state = require('../utils/stateHelpers');
const chatHistory = require('../utils/chatHistory');

function extractOutboundText(content: any): string {
  if (typeof content === 'string') return content.trim();
  if (!content || typeof content !== 'object') return '';
  if (typeof content.text === 'string') return content.text.trim();
  if (typeof content.caption === 'string') return content.caption.trim();
  return '';
}

class WhatsAppBot {
  sock: any;
  isConnected: boolean;
  onlineSince: any;
  botUserId: any;
  botLid: any;
  stats: any;
  pairingRequested: boolean;
  pairingCodeShown: boolean;
  pairingTimer: any;
  phoneNumber: any;
  reconnectAttempts: number;
  dataLoaded: boolean;

  constructor() {
    this.sock = null;
    this.isConnected = false;
    this.onlineSince = null;
    this.botUserId = null;
    this.botLid = null;
    this.stats = global.botStats;

    this.pairingRequested = false;
    this.pairingCodeShown = false;
    this.pairingTimer = null;
    this.phoneNumber = null;
    this.reconnectAttempts = 0;

    this.dataLoaded = false;
  }

  async start() {
    try {
      this.printBanner();
      this.ensureDirectories();

      if (!this.dataLoaded) {
        this.loadData();
        this.dataLoaded = true;
      }

      housekeeping.setupIntervals();
      await this.connect();

      global.botInstance = this;

      try {
        pairingSessions.loadAll();
      } catch (err) {
        console.error('Failed to load paired sessions:', (err as Error).message);
      }
    } catch (err) {
      console.error('Startup error:', (err as Error).message);
      setTimeout(() => this.start(), 5000);
    }
  }

  printBanner() {
    console.log(`
════════════════════════
   ${config.botName} v${config.botVersion}
════════════════════════
`);
  }

  ensureDirectories() {
    const dirs = ['./temp', './data', './auth_info', './auth_pairs'];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`Created directory: ${dir}`);
      }
    }
  }

  loadData() {
    const userCount = userModel.loadAll();
    economyModel.migrate();
    botState.load();
    groupSettings.loadAll();
    const nameCount = contactNameModel.loadAll();

    console.log(`Loaded user data for ${userCount} users`);
    console.log(`Loaded contact names for ${nameCount} contacts`);
    console.log(`Bot mode: ${global.botMode.toUpperCase()}`);
    console.log(`ChatBot state: ${global.chatbotState ? 'ACTIVE' : 'INACTIVE'}`);
  }

  async connect() {
    if (this.pairingTimer) {
      clearTimeout(this.pairingTimer);
      this.pairingTimer = null;
    }

    this.pairingRequested = false;
    this.pairingCodeShown = false;

    const { sock, saveCreds } = await socketConnection.createSocket();

    this.sock = sock;
    this.wrapSendMessage(sock);

    socketEvents.attach(sock, this, saveCreds);
  }

  // Wraps sendMessage so every outbound message ID is recorded. The
  // delete command and the "reply to bot" detector rely on this.
  wrapSendMessage(sock) {
    const original = sock.sendMessage.bind(sock);

    sock.sendMessage = async (jid, content, options = {}) => {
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

        if (!isMutation && sent) {
          if (sent.key && sent.key.id) {
            state.trackBotMessage(sent.key.id, jid);
          }

          const text = extractOutboundText(content);
          if (text) chatHistory.appendBotMessage(jid, text);
        }
        return sent;
      } catch (err) {
        console.error('Send message error:', (err as Error).message);
        return null;
      }
    };
  }
}

module.exports = WhatsAppBot;
export {};
