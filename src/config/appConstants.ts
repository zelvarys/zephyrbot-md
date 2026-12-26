const path = require('path');
const environment = require('./environment');

// Data files (runtime, user-specific, gitignored)
const dataDir = path.join(__dirname, '../../data');
const userProfilesPath = path.join(dataDir, 'user_profiles.json');
const botSettingsPath = path.join(dataDir, 'bot_settings.json');
const notesPath = path.join(dataDir, 'notes.json');
const groupSettingsPath = path.join(dataDir, 'group_settings.json');
const contactNamesPath = path.join(dataDir, 'contact_names.json');

// Content files (static, committed)
const contentDir = path.join(__dirname, '../../content');
const botImagePath = path.join(__dirname, '../../assets/bot_image.jpg');

// Bot identity
const botVersion = environment.botVersion;
const botRepositoryUrl = environment.botRepositoryUrl;
const botUserAgent = `ZephyrBot/${botVersion}`;
const botUserAgentFull = `${botUserAgent} (${botRepositoryUrl})`;

// AI limits and timings
const maxAiResponseLength = 4000;
const aiCooldownTime = 10000;
const summaryMaxMessages = 50;
const ttsMaxLength = 200;

const commandCooldown = 2000;
const messageIdTtl = 30 * 60 * 1000;

const youtubeRegex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|youtu\.be)\/(?:watch\?v=|embed\/|v\/|shorts\/)?([a-zA-Z0-9_-]{11})/;
const tiktokRegex = /(?:https?:\/\/)?(?:www\.)?(?:tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com)\/.+/i;
const facebookRegex = /(?:https?:\/\/)?(?:www\.)?(?:facebook\.com|fb\.watch)\/.+/i;

const cryptoApiUrl = 'https://api.coingecko.com/api/v3/simple/price';
const supportedCryptos = [
  'bitcoin',
  'ethereum',
  'bnb',
  'solana',
  'cardano',
  'ripple',
  'dogecoin'
];

const gameSettings = {
  guessMaxAttempts: 7,
  scrambleMaxAttempts: 5,
  riddleMaxAttempts: 5,
  flagMaxAttempts: 3,
  hangmanMaxWrong: 6
};

// Lobby-based multiplayer settings
const lobbySettings = {
  joinWindowMs: 90 * 1000,
  minPlayers: 3,
  maxPlayers: 8,
  turnTimeoutMs: 20 * 1000,
  pruneIntervalMs: 30 * 1000
};

const tiers = [
  { name: 'Ascendant', minLevel: 80 },
  { name: 'Mythic', minLevel: 65 },
  { name: 'Legend', minLevel: 50 },
  { name: 'Hero', minLevel: 40 },
  { name: 'Champion', minLevel: 30 },
  { name: 'Paladin', minLevel: 25 },
  { name: 'Warden', minLevel: 20 },
  { name: 'Vanguard', minLevel: 16 },
  { name: 'Nomad', minLevel: 12 },
  { name: 'Knight', minLevel: 8 },
  { name: 'Squire', minLevel: 5 },
  { name: 'Scout', minLevel: 3 },
  { name: 'Novice', minLevel: 1 }
];

const commandReactions = {
  define: '🔍',
  animesearch: '🔍',
  wiki: '🔍',
  weather: '🔍',
  play: '🔍',
  apk: '🔍',
  location: '🔍',
  element: '🔍',
  crypto: '🔍',
  flag: '🔍',
  getpp: '🔍',
  url: '⏳️'
};

const categoryReactions = {
  Admin: '⏳️',
  AI: '⏳️',
  Bot: '⏳️',
  Downloader: '⏳️',
  Adventure: '⏳️',
  Fun: '⏳️',
  Games: '⏳️',
  General: '⏳️',
  'IMAGE-FX': '⏳️',
  Search: '🔍',
  Tools: '⏳️'
};


module.exports = {
  dataDir,
  userProfilesPath,
  botSettingsPath,
  notesPath,
  groupSettingsPath,
  contactNamesPath,
  contentDir,
  botImagePath,
  botVersion,
  botRepositoryUrl,
  botUserAgent,
  botUserAgentFull,
  maxAiResponseLength,
  aiCooldownTime,
  summaryMaxMessages,
  ttsMaxLength,
  commandCooldown,
  messageIdTtl,
  youtubeRegex,
  tiktokRegex,
  facebookRegex,
  cryptoApiUrl,
  supportedCryptos,
  gameSettings,
  lobbySettings,
  tiers,
  commandReactions,
  categoryReactions
};
export {};
