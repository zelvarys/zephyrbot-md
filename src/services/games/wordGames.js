const config = require('../../config');
const { load } = require('../../utils/contentLoader');
const gameRules = require('../../utils/gameRules');
const userModel = require('../../models/userModel');
const gameStatsModel = require('../../models/gameStatsModel');
const { isWord } = require('../../utils/wordValidator');

function activeGameMessage(chatJid) {
  if (gameRules.canStartGame(chatJid, 'anagram')) return null;
  const active = global.activeGames.get(chatJid);
  return `❌ A ${gameRules.gameLabel(active.type)} game is already active!`;
}

function recordParticipation(userJid) {
  if (userJid) userModel.recordParticipation(userJid);
}

function startAnagram(chatJid, bot, userJid) {
  const blocked = activeGameMessage(chatJid);
  if (blocked) return blocked;

  if (bot && bot.stats) bot.stats.gamesPlayed++;

  const words = load('word_scramble');
  const wordData = words[Math.floor(Math.random() * words.length)];
  const now = Date.now();

  global.activeGames.set(chatJid, {
    type: 'anagram',
    word: wordData.word,
    scrambled: wordData.scrambled,
    hint: wordData.hint,
    attempts: 0,
    maxAttempts: 3,
    startTime: now,
    lastActivity: now,
    gameMessageId: null,
    lastMessageId: null
  });

  recordParticipation(userJid);

  return `*Unscramble:* ${wordData.scrambled}
*Hint:* ${wordData.hint}

• Reply with the word. You have 3 attempts.`;
}

function processAnagram(chatJid, userJid, rawGuess) {
  const game = global.activeGames.get(chatJid);
  if (!game || game.type !== 'anagram') return null;

  gameRules.touchGame(game);
  recordParticipation(userJid);

  const guess = String(rawGuess).trim().toUpperCase();
  const answer = String(game.word).toUpperCase();

  if (guess === answer) {
    global.activeGames.delete(chatJid);
    userModel.addPoints(userJid, 30);
    userModel.addWin(userJid);
    gameStatsModel.increment('anagram', 30);

    return {
      result: `🎉 *CORRECT* +30 points!\nThe word was *${game.word}*\n\n• Play again: ${config.prefix}anagram`,
      won: true,
      gameOver: true
    };
  }

  game.attempts++;

  if (game.attempts >= game.maxAttempts) {
    global.activeGames.delete(chatJid);
    return {
      result: `❌ *Game Over!*\nThe word was *${game.word}*\n\n• Play again: ${config.prefix}anagram`,
      won: false,
      gameOver: true
    };
  }

  let hint = '❌ Wrong. Try again!\n';

  if (game.attempts === 1) {
    hint += `First letter: *${answer.charAt(0)}*\n`;
  } else if (game.attempts === 2) {
    hint += `Last letter: *${answer.charAt(answer.length - 1)}*\n`;
  }

  const remaining = game.maxAttempts - game.attempts;
  hint += `${remaining} attempt${remaining > 1 ? 's' : ''} left.`;

  return { result: hint, won: false, gameOver: false };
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

  if (bot && bot.stats) bot.stats.gamesPlayed++;

  const words = load('wordle');
  const word = words[Math.floor(Math.random() * words.length)].toLowerCase();
  const now = Date.now();

  global.activeGames.set(chatJid, {
    type: 'wordle',
    word,
    guesses: [],
    revealed: [],
    maxAttempts: 6,
    startTime: now,
    lastActivity: now,
    gameMessageId: null,
    lastMessageId: null
  });

  recordParticipation(userJid);

  return `Guess the 5-letter word in 6 tries.
🟩 right letter, right spot
🟨 right letter, wrong spot
⬛ letter not in the word

• Reply with a 5-letter word.`;
}

function processWordle(chatJid, userJid, rawGuess) {
  const game = global.activeGames.get(chatJid);
  if (!game || game.type !== 'wordle') return null;

  gameRules.touchGame(game);
  recordParticipation(userJid);

  const guess = String(rawGuess).trim().toLowerCase();

  if (!/^[a-z]{5}$/.test(guess)) {
    return { result: '❌ Please reply with a 5-letter word.', won: false, gameOver: false };
  }

  if (!isWord(guess)) {
    return { result: '❌ I do not know that word. Try another one.', won: false, gameOver: false };
  }

  const score = scoreWordle(guess, game.word);
  game.guesses.push({ word: guess, score });

  const board = game.guesses
    .map((entry) => `${formatWordle(entry.score)}  ${entry.word.toUpperCase()}`)
    .join('\n');

  if (guess === game.word) {
    global.activeGames.delete(chatJid);
    userModel.addPoints(userJid, 50);
    userModel.addWin(userJid);
    gameStatsModel.increment('wordle', 50);

    return {
      result: `🎉 *SOLVED* +50 points!\n${board}\n\nThe word was *${game.word.toUpperCase()}*`,
      won: true,
      gameOver: true
    };
  }

  if (game.guesses.length >= game.maxAttempts) {
    global.activeGames.delete(chatJid);
    userModel.addPoints(userJid, 10);
    gameStatsModel.increment('wordle', 10);

    return {
      result: `❌ *Game Over*\n${board}\n\nThe word was *${game.word.toUpperCase()}*\n• Play again: ${config.prefix}wordle`,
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

function startWordChain(chatJid, bot, userJid) {
  const blocked = activeGameMessage(chatJid);
  if (blocked) return blocked;

  if (bot && bot.stats) bot.stats.gamesPlayed++;

  const starters = load('wordchain_starters');
  const starter = starters[Math.floor(Math.random() * starters.length)].toLowerCase();
  const now = Date.now();

  global.activeGames.set(chatJid, {
    type: 'wordchain',
    lastWord: starter,
    used: [starter],
    scores: {},
    startTime: now,
    lastActivity: now,
    gameMessageId: null,
    lastMessageId: null
  });

  recordParticipation(userJid);

  return `Start: *${starter.toUpperCase()}*

• Reply with a word starting with *${starter.slice(-1).toUpperCase()}*.
• Each valid word earns 5 points.`;
}

function processWordChain(chatJid, userJid, rawGuess) {
  const game = global.activeGames.get(chatJid);
  if (!game || game.type !== 'wordchain') return null;

  gameRules.touchGame(game);
  recordParticipation(userJid);

  const guess = String(rawGuess).toLowerCase().replace(/[^a-z]/g, '');

  if (guess.length < 2) {
    return { result: '❌ Send a valid English word.', won: false, gameOver: false };
  }

  if (!isWord(guess)) {
    return { result: '❌ I do not know that word. Try another one.', won: false, gameOver: false };
  }

  if (game.used.includes(guess)) {
    return { result: '❌ That word was already used.', won: false, gameOver: false };
  }

  const required = game.lastWord.slice(-1);
  if (guess.charAt(0) !== required) {
    return {
      result: `❌ Your word must start with *${required.toUpperCase()}*.`,
      won: false,
      gameOver: false
    };
  }

  game.used.push(guess);
  game.lastWord = guess;
  game.scores[userJid || 'unknown'] = (game.scores[userJid || 'unknown'] || 0) + 5;

  userModel.addPoints(userJid, 5);
  gameStatsModel.increment('wordchain', 5);

  return {
    result: `✅ *+5 points*\nNext word must start with *${guess.slice(-1).toUpperCase()}*.\nWords used: ${game.used.length}`,
    won: true,
    gameOver: false
  };
}

module.exports = {
  startAnagram,
  processAnagram,
  startWordle,
  processWordle,
  startWordChain,
  processWordChain
};
