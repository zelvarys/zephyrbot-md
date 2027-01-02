const fs = require('fs');
const path = require('path');
const axios = require('axios');
const documents = require('../documents/documentBuilder');

const TEMPLATE_PATH = path.join(__dirname, '../../../assets/profile_card.svg');
const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1140;
const PROGRESS_TRACK_WIDTH = 924;
const HEALTH_TRACK_WIDTH = 924;
const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

const TIER_PALETTES = {
  Novice: ['#2DD4BF', '#0EA5E9'],
  Scout: ['#38BDF8', '#6366F1'],
  Veteran: ['#60A5FA', '#8B5CF6'],
  Knight: ['#818CF8', '#C084FC'],
  Vanguard: ['#A78BFA', '#F472B6'],
  Paladin: ['#FBBF24', '#F97316'],
  Champion: ['#FB7185', '#F43F5E'],
  Mythic: ['#F472B6', '#FBBF24']
};

let templateCache = '';

function loadTemplate() {
  if (!templateCache) templateCache = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  return templateCache;
}

function clamp(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.min(max, Math.max(min, number));
}

function cleanText(value, fallback = '') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function truncate(value, max) {
  const chars = [...value];
  if (chars.length <= max) return value;
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function fitNameSize(name) {
  let size = 62;
  while (size > 36 && name.length * size * 0.62 > 560) size -= 2;
  return size;
}

function initialsFor(name) {
  const words = cleanText(name).split(' ').filter(Boolean);
  const firstLetter = (word) => [...word].find((char) => /[\p{L}\p{N}]/u.test(char)) || '';

  if (words.length > 1) {
    const initials = `${firstLetter(words[0])}${firstLetter(words[words.length - 1])}`;
    if (initials) return initials.toUpperCase();
  }

  const chars = [...cleanText(name)].filter((char) => /[\p{L}\p{N}]/u.test(char));
  return (chars.slice(0, 2).join('') || '?').toUpperCase();
}

function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return Math.max(0, Math.floor(number)).toLocaleString('en-US');
}

function paletteForTier(tier) {
  return TIER_PALETTES[tier] || TIER_PALETTES.Novice;
}

function detectImageMime(buffer) {
  if (!buffer || buffer.length < 4) return '';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  return '';
}

async function fetchAvatarDataUri(sock, jid) {
  if (!sock || !jid || typeof sock.profilePictureUrl !== 'function') return '';

  for (const type of ['image', 'preview']) {
    let url = '';
    try {
      url = await sock.profilePictureUrl(jid, type);
    } catch (err) {
      continue;
    }

    if (!url) continue;

    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 10000,
        maxContentLength: MAX_AVATAR_BYTES,
        maxBodyLength: MAX_AVATAR_BYTES,
        headers: { Accept: 'image/jpeg,image/png,image/*;q=0.8' }
      });
      const buffer = Buffer.from(response.data);
      const mime = detectImageMime(buffer);
      if (!buffer.length || buffer.length > MAX_AVATAR_BYTES || !mime) continue;
      return `data:${mime};base64,${buffer.toString('base64')}`;
    } catch (err) {
      // Try the next available profile picture size.
    }
  }

  return '';
}

function buildProfileCardSvg(stats, avatarDataUri = '') {
  const rawName = cleanText(stats.name, 'Adventurer');
  const name = truncate(rawName, 24);
  const tier = cleanText(stats.tier, 'Novice');
  const [accent, accent2] = paletteForTier(tier);
  const progress = Math.round(clamp(stats.progress, 0, 100));
  const progressWidth = Math.round((PROGRESS_TRACK_WIDTH * progress) / 100);
  const maxHealth = Math.max(0, Math.floor(Number(stats.maxHealth) || 0));
  const health = Math.round(clamp(stats.health, 0, maxHealth || 1));
  const healthPct = maxHealth > 0 ? Math.round((health / maxHealth) * 100) : 0;
  const healthWidth = Math.round((HEALTH_TRACK_WIDTH * healthPct) / 100);
  const level = Math.max(1, Math.floor(Number(stats.level) || 1));
  const rank = cleanText(stats.rank, '?');
  const handle = truncate(cleanText(stats.handle), 14);
  const rankLine = handle
    ? `${handle}  •  #${rank}  •  ECONOMY RANK`
    : `#${rank}  •  ECONOMY RANK`;

  const avatarImage = avatarDataUri
    ? `<image href="${avatarDataUri}" x="98" y="260" width="272" height="272" preserveAspectRatio="xMidYMid slice"/>`
    : '';

  const values = {
    ACCENT: accent,
    ACCENT_2: accent2,
    AVATAR_IMAGE: avatarImage,
    INITIALS: documents.escapeXml(initialsFor(rawName)),
    NAME_SIZE: String(fitNameSize(name)),
    NAME: documents.escapeXml(name),
    RANK_LINE: documents.escapeXml(rankLine),
    TIER: documents.escapeXml(tier.toUpperCase()),
    LEVEL: String(level),
    PROGRESS: String(progress),
    PROGRESS_WIDTH: String(progressWidth),
    PROGRESS_HIGHLIGHT: String(Math.max(0, progressWidth - 16)),
    NEXT_LEVEL_XP: documents.escapeXml(formatNumber(stats.nextLevelXp)),
    WALLET: documents.escapeXml(cleanText(stats.wallet, '0g')),
    HEALTH: `${health}/${maxHealth}`,
    HEALTH_PCT: String(healthPct),
    HEALTH_WIDTH: String(healthWidth),
    HEALTH_HIGHLIGHT: String(Math.max(0, healthWidth - 16)),
    POINTS: documents.escapeXml(formatNumber(stats.points)),
    JOINED: documents.escapeXml(cleanText(stats.joined, 'Unknown'))
  };

  return loadTemplate().replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
}

async function renderProfileCardPng(stats, avatarDataUri = '') {
  const svg = buildProfileCardSvg(stats, avatarDataUri);
  return documents.svgToPng(svg, CARD_WIDTH, CARD_HEIGHT);
}

module.exports = {
  CARD_WIDTH,
  CARD_HEIGHT,
  TIER_PALETTES,
  buildProfileCardSvg,
  fetchAvatarDataUri,
  initialsFor,
  paletteForTier,
  renderProfileCardPng
};
