const gameRules = require('../../utils/gameRules');
const userModel = require('../../models/userModel');
const gameStatsModel = require('../../models/gameStatsModel');

const EMOJIS = [
  '🍎', '🍊', '🍋', '🍇', '🍉', '🍓', '🍒', '🥝', '🍍', '🥑',
  '🍌', '🍐', '🍑', '🥥', '🍅', '🥕', '🌽', '🍄', '🌶️', '🍆'
];

function activeGameMessage(chatJid) {
  if (gameRules.canStartGame(chatJid, 'eye')) return null;
  const active = global.activeGames.get(chatJid);
  return `❌ A ${gameRules.gameLabel(active.type)} game is already active!`;
}

function buildGrid(base, odd, oddRow, oddCol) {
  const lines = [];

  for (let row = 1; row <= 5; row++) {
    const cells = [];
    for (let col = 1; col <= 5; col++) {
      cells.push(row === oddRow && col === oddCol ? odd : base);
    }
    lines.push(cells.join(' '));
  }

  return lines.join('\n');
}

function startEye(chatJid, bot, userJid) {
  const blocked = activeGameMessage(chatJid);
  if (blocked) return blocked;

  if (bot && bot.stats) bot.stats.gamesPlayed++;

  const shuffled = [...EMOJIS].sort(() => Math.random() - 0.5);
  const base = shuffled[0];
  const odd = shuffled[1];
  const oddRow = Math.floor(Math.random() * 5) + 1;
  const oddCol = Math.floor(Math.random() * 5) + 1;
  const now = Date.now();

  global.activeGames.set(chatJid, {
    type: 'eye',
    base,
    odd,
    oddRow,
    oddCol,
    hints: 0,
    attempts: 0,
    maxAttempts: 3,
    startTime: now,
    lastActivity: now,
    gameMessageId: null,
    lastMessageId: null
  });

  if (userJid) userModel.recordParticipation(userJid);

  return `✧ *EYE TEST*
Find the odd emoji in the grid:

${buildGrid(base, odd, oddRow, oddCol)}

▸ Reply with row,column (example: 3,4).
▸ You have 3 attempts.`;
}

function processEye(chatJid, userJid, rawGuess) {
  const game = global.activeGames.get(chatJid);
  if (!game || game.type !== 'eye') return null;

  gameRules.touchGame(game);

  if (userJid) userModel.recordParticipation(userJid);

  const match = String(rawGuess).trim().match(/^([1-5])\s*[, ]\s*([1-5])$/);

  if (!match) {
    return {
      result: '❌ Reply with a row and column, for example 3,4.',
      won: false,
      gameOver: false
    };
  }

  const row = Number(match[1]);
  const col = Number(match[2]);

  if (row === game.oddRow && col === game.oddCol) {
    global.activeGames.delete(chatJid);
    userModel.addPoints(userJid, 15);
    userModel.addWin(userJid);
    gameStatsModel.increment('eye', 15);

    return {
      result: `🎉 *CORRECT* +15 points!\nThe odd emoji was ${game.odd} at ${row},${col}.`,
      won: true,
      gameOver: true
    };
  }

  game.attempts++;

  if (game.attempts >= game.maxAttempts) {
    global.activeGames.delete(chatJid);
    return {
      result: `❌ *Game Over!*\nThe odd emoji was ${game.odd} at ${game.oddRow},${game.oddCol}.`,
      won: false,
      gameOver: true
    };
  }

  const remaining = game.maxAttempts - game.attempts;
  return {
    result: `❌ Not that one. ${remaining} attempt${remaining > 1 ? 's' : ''} left.`,
    won: false,
    gameOver: false
  };
}

module.exports = { startEye, processEye };
