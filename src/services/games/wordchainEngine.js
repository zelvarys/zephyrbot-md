const wordValidator = require('../../utils/wordValidator');
const { load } = require('../../utils/contentLoader');

const minPlayers = 3;
const maxPlayers = 8;
const STARTER_ENDINGS = new Set(['a', 'e', 'i', 'l', 'n', 'o', 'r', 's', 't', 'u', 'y']);

function starterWords() {
  const pool = (load('wordle') || [])
    .map((word) => String(word || '').trim().toLowerCase())
    .filter((word) => /^[a-z]{4,9}$/.test(word) && STARTER_ENDINGS.has(word.slice(-1)));
  return pool.length ? [...new Set(pool)] : ['about'];
}

function startGame(orderedPlayers) {
  const starters = starterWords();
  const starter = starters[Math.floor(Math.random() * starters.length)].toUpperCase();

  const state = {
    type: 'wordchain',
    players: orderedPlayers.slice(),
    eliminated: [],
    currentPlayer: orderedPlayers[0],
    turnOrder: orderedPlayers.slice(),
    turnIndex: 0,
    lastWord: starter,
    usedWords: [starter],
    gameMessageId: null,
    lastMessageId: null
  };

  return {
    text: `The chain starts with *${starter}*.

Next word must start with *${starter.slice(-1)}*.
You have 20 seconds on your turn.

> @${state.currentPlayer.split('@')[0]}, reply with a word!`,
    mentions: [state.currentPlayer],
    state
  };
}

function handleTurn(game, userJid, text) {
  if (game.currentPlayer !== userJid) return null;

  const word = String(text).trim().toUpperCase().replace(/[^A-Z]/g, '');

  if (word.length < 2) {
    return eliminateCurrent(game, 'invalid word');
  }

  const required = game.lastWord.slice(-1);

  if (word.charAt(0) !== required) {
    return eliminateCurrent(game, `must start with ${required}`);
  }

  if (!wordValidator.isWord(word)) {
    return eliminateCurrent(game, 'not a real word');
  }

  if (game.usedWords.includes(word)) {
    return eliminateCurrent(game, 'already used');
  }

  game.usedWords.push(word);
  game.lastWord = word;

  game.turnIndex = (game.turnIndex + 1) % game.turnOrder.length;
  game.currentPlayer = game.turnOrder[game.turnIndex];

  return {
    text: `✓ *${word}* accepted.

Next word must start with *${word.slice(-1)}*.
Words used: ${game.usedWords.length}
> @${game.currentPlayer.split('@')[0]}, your turn! (20s)`,
    mentions: [game.currentPlayer],
    gameOver: null
  };
}

function handleTimeout(game) {
  return eliminateCurrent(game, 'timeout');
}

function eliminateCurrent(game, reason) {
  const loser = game.currentPlayer;
  game.eliminated.push(loser);

  const idx = game.turnOrder.indexOf(loser);
  if (idx !== -1) game.turnOrder.splice(idx, 1);

  if (game.turnOrder.length === 1) {
    const winner = game.turnOrder[0];
    return {
      text: `💥 @${loser.split('@')[0]} is out (${reason})!

🏆 *@${winner.split('@')[0]} WINS WORDCHAIN!*`,
      mentions: [loser, winner],
      gameOver: { winners: [winner], losers: game.eliminated }
    };
  }

  if (game.turnOrder.length === 0) {
    return {
      text: '💥 Everyone eliminated. No winner.',
      mentions: [loser],
      gameOver: { winners: [], losers: game.eliminated }
    };
  }

  if (game.turnIndex >= game.turnOrder.length) game.turnIndex = 0;
  game.currentPlayer = game.turnOrder[game.turnIndex];

  return {
    text: `💥 @${loser.split('@')[0]} is out (${reason})!

Next word must start with *${game.lastWord.slice(-1)}*.
Words used: ${game.usedWords.length}
> @${game.currentPlayer.split('@')[0]}, your turn! (20s)`,
    mentions: [loser, game.currentPlayer],
    gameOver: null
  };
}

module.exports = {
  minPlayers,
  maxPlayers,
  startGame,
  handleTurn,
  handleTimeout
};
