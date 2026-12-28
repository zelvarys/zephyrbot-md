const config = require('../../config');
const { load } = require('../../utils/contentLoader');
const gameRules = require('../../utils/gameRules');
const { isWord } = require('../../utils/wordValidator');

function activeGameMessage(chatJid) {
  if (gameRules.canStartGame(chatJid, 'wordle')) return null;
  const active = global.activeGames.get(chatJid);
  return `✗ A ${gameRules.gameLabel(active.type)} game is already active!`;
}

function scoreWordle(guess, answer) {
  const result = new Array(5).fill('absent');
  const remaining = {};

  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) {
      result[i] = 'correct';
    } else {
      remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
    }
  }

  for (let i = 0; i < 5; i++) {
    if (result[i] === 'correct') continue;
    if ((remaining[guess[i]] || 0) > 0) {
      result[i] = 'present';
      remaining[guess[i]]--;
    }
  }

  return result;
}

function formatWordle(score) {
  return score
    .map((entry) => (entry === 'correct' ? '🟩' : entry === 'present' ? '🟨' : '⬛'))
    .join('');
}

function startWordle(chatJid, bot, userJid) {
  const blocked = activeGameMessage(chatJid);
  if (blocked) return blocked;

  const words = load('wordle');
  const word = words[Math.floor(Math.random() * words.length)].toLowerCase();
  const now = Date.now();

  global.activeGames.set(chatJid, {
    type: 'wordle',
    word,
    guesses: [],
    revealed: [],
    maxAttempts: 7,
    startTime: now,
    lastActivity: now,
    gameMessageId: null,
    lastMessageId: null
  });

  return `Guess the 5-letter word in 7 tries.
🟩 right letter, right spot
🟨 right letter, wrong spot
⬛ letter not in the word

> Reply with a 5-letter word.`;
}

function processWordle(chatJid, userJid, rawGuess) {
  const game = global.activeGames.get(chatJid);
  if (!game || game.type !== 'wordle') return null;

  gameRules.touchGame(game);

  const guess = String(rawGuess).trim().toLowerCase();

  if (!/^[a-z]{5}$/.test(guess)) {
    return { result: '✗ Please reply with a 5-letter word.', won: false, gameOver: false };
  }

  if (!isWord(guess)) {
    return { result: '✗ I do not know that word. Try another one.', won: false, gameOver: false };
  }

  const score = scoreWordle(guess, game.word);
  game.guesses.push({ word: guess, score });

  const board = game.guesses
    .map((entry) => `${formatWordle(entry.score)}  ${entry.word.toUpperCase()}`)
    .join('\n');

  if (guess === game.word) {
    global.activeGames.delete(chatJid);

    return {
      result: `✓ *SOLVED!*\n${board}\n\nThe word was *${game.word.toUpperCase()}*`,
      won: true,
      gameOver: true
    };
  }

  if (game.guesses.length >= game.maxAttempts) {
    global.activeGames.delete(chatJid);

    return {
      result: `✗ *Game Over*\n${board}\n\nThe word was *${game.word.toUpperCase()}*\n> Play again: ${config.prefix}wordle`,
      won: false,
      gameOver: true
    };
  }

  const remaining = game.maxAttempts - game.guesses.length;
  return {
    result: `${board}\n\n${remaining} attempt${remaining > 1 ? 's' : ''} left.`,
    won: false,
    gameOver: false
  };
}

module.exports = {
  startWordle,
  processWordle
};
