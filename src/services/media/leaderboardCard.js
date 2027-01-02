const fs = require('fs');
const path = require('path');
const documents = require('../documents/documentBuilder');

const TEMPLATE_PATH = path.join(__dirname, '../../../assets/leaderboard_card.svg');
const CARD_WIDTH = 1080;
const BODY_START_Y = 212;
const ROW_HEIGHT = 84;
const ROW_STEP = 94;
const BOTTOM_PADDING = 90;

const RANK_STYLES = {
  1: {
    rowFill: '#FBBF24',
    rowFillOpacity: '0.075',
    rowStroke: '#FBBF24',
    rowStrokeOpacity: '0.34',
    badgeFill: '#FBBF24',
    badgeFillOpacity: '0.18',
    badgeStroke: '#FBBF24',
    badgeStrokeOpacity: '0.65',
    text: '#FDE68A'
  },
  2: {
    rowFill: '#CBD5E1',
    rowFillOpacity: '0.05',
    rowStroke: '#CBD5E1',
    rowStrokeOpacity: '0.24',
    badgeFill: '#CBD5E1',
    badgeFillOpacity: '0.16',
    badgeStroke: '#CBD5E1',
    badgeStrokeOpacity: '0.5',
    text: '#E2E8F0'
  },
  3: {
    rowFill: '#F97316',
    rowFillOpacity: '0.055',
    rowStroke: '#F97316',
    rowStrokeOpacity: '0.26',
    badgeFill: '#F97316',
    badgeFillOpacity: '0.16',
    badgeStroke: '#F97316',
    badgeStrokeOpacity: '0.5',
    text: '#FDBA74'
  }
};

const DEFAULT_RANK_STYLE = {
  rowFill: '#FFFFFF',
  rowFillOpacity: '0.035',
  rowStroke: '#FFFFFF',
  rowStrokeOpacity: '0.07',
  badgeFill: '#FBBF24',
  badgeFillOpacity: '0.10',
  badgeStroke: '#FBBF24',
  badgeStrokeOpacity: '0.30',
  text: '#FBBF24'
};

let templateCache = '';

function loadTemplate() {
  if (!templateCache) templateCache = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  return templateCache;
}

function escapeXml(value) {
  return documents.escapeXml(value);
}

function cleanText(value, fallback = '') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function fitNameSize(name) {
  const chars = [...name].length;
  let size = 24;
  while (size > 11 && chars * size * 0.65 > 560) size -= 1;
  return size;
}

function rankStyle(rank) {
  return RANK_STYLES[rank] || DEFAULT_RANK_STYLE;
}

function buildLeaderboardBody(players) {
  if (!players.length) {
    const body = [
      '<rect x="78" y="232" width="924" height="260" rx="32" fill="#FFFFFF" fill-opacity="0.03" stroke="#FFFFFF" stroke-opacity="0.07"/>',
      '<text x="540" y="360" text-anchor="middle" font-size="28" font-weight="700" fill="#F8FAFF">No players yet</text>',
      '<text x="540" y="396" text-anchor="middle" font-size="16" fill="#8CA0C6">Start chatting to claim the first spot.</text>'
    ].join('');
    return { body, bottom: 492 };
  }

  let body = '';
  let lastBottom = BODY_START_Y;

  players.forEach((player, index) => {
    const rank = index + 1;
    const y = BODY_START_Y + index * ROW_STEP;
    const style = rankStyle(rank);
    const name = cleanText(player.name, 'Adventurer');
    const nameSize = fitNameSize(name);
    const level = Math.max(1, Math.floor(Number(player.level) || 1));
    const tier = cleanText(player.tier, 'Novice');
    const points = Math.max(0, Math.floor(Number(player.points) || 0));

    body += '<g>';
    body += `<rect x="78" y="${y}" width="924" height="${ROW_HEIGHT}" rx="24" fill="${style.rowFill}" fill-opacity="${style.rowFillOpacity}" stroke="${style.rowStroke}" stroke-opacity="${style.rowStrokeOpacity}"/>`;
    body += `<circle cx="122" cy="${y + 42}" r="24" fill="${style.badgeFill}" fill-opacity="${style.badgeFillOpacity}" stroke="${style.badgeStroke}" stroke-opacity="${style.badgeStrokeOpacity}"/>`;
    body += `<text x="122" y="${y + 50}" text-anchor="middle" font-size="20" font-weight="700" fill="${style.text}">#${rank}</text>`;
    body += `<text x="164" y="${y + 38}" font-size="${nameSize}" font-weight="700" fill="#F8FAFF">${escapeXml(name)}</text>`;
    body += `<text x="164" y="${y + 65}" font-size="16" font-weight="600" fill="#8CA0C6">Lv ${level}  &#8226;  ${escapeXml(tier)}</text>`;
    body += `<text x="966" y="${y + 40}" text-anchor="end" font-size="23" font-weight="700" fill="#FBBF24">${points}</text>`;
    body += `<text x="966" y="${y + 65}" text-anchor="end" font-size="12" font-weight="700" letter-spacing="3" fill="#8CA0C6">POINTS</text>`;
    body += '</g>';

    lastBottom = y + ROW_HEIGHT;
  });

  return { body, bottom: lastBottom };
}

function buildLeaderboardCard(stats) {
  const players = Array.isArray(stats.players) ? stats.players.slice(0, 10) : [];
  const totalPlayers = Math.max(0, Math.floor(Number(stats.totalPlayers) || 0));
  const { body, bottom } = buildLeaderboardBody(players);
  const height = bottom + BOTTOM_PADDING;

  const values = {
    HEIGHT: String(height),
    PANEL_HEIGHT: String(height - 48),
    INNER_HEIGHT: String(height - 84),
    TOTAL_PLAYERS: String(totalPlayers),
    BODY: body
  };

  return {
    svg: loadTemplate().replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
    ),
    height
  };
}

function buildLeaderboardCardSvg(stats) {
  return buildLeaderboardCard(stats).svg;
}

async function renderLeaderboardCardPng(stats) {
  const { svg, height } = buildLeaderboardCard(stats);
  return documents.svgToPng(svg, CARD_WIDTH, height);
}

module.exports = {
  CARD_WIDTH,
  buildLeaderboardCard,
  buildLeaderboardCardSvg,
  renderLeaderboardCardPng
};
