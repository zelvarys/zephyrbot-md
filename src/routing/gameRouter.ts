const gameRules = require('../utils/gameRules');
const tictactoeEngine = require('../services/games/tictactoeEngine');
const duoGames = require('../commands/gameCommands/duoGames');
const wordGames = require('../services/games/wordGames');
const eyeGame = require('../services/games/eyeGame');
const reactions = require('../utils/messageReactions');
const formatter = require('../utils/commandFormat');

const REACTIVE_GAMES = ['trivia', 'riddle', 'wordScramble', 'flag', 'anagram', 'wordle', 'wordchain', 'eye'];
const SLOW_GAMES = ['hangman', 'riddle', 'wordScramble', 'anagram', 'wordle', 'wordchain', 'eye'];

async function routeGameAnswer(sock, msg, text, sender, userJid, repliedToMessageId) {
  if (/^[1-9]$/.test(text.trim())) {
    if (tictactoeEngine.ownsReply(sender, userJid, repliedToMessageId)) {
      await duoGames.handleReply(
        formatter.wrapSocket(sock, 'tictactoe'),
        sender,
        userJid,
        msg,
        text.trim()
      );
      return true;
    }
  }

  const game = global.activeGames.get(sender);
  if (!game) return false;

  const gameSock = formatter.wrapSocket(sock, game.type);

  const chainMatched =
    repliedToMessageId &&
    (repliedToMessageId === game.gameMessageId || repliedToMessageId === game.lastMessageId);

  const isSlow = SLOW_GAMES.includes(game.type);
  const isShapedAnswer = matchesShape(game.type, text.trim());

  if (!chainMatched && !(isSlow && isShapedAnswer)) {
    return false;
  }

  const result = processGameText(game.type, sender, userJid, text.trim());
  if (!result) return false;

  const sent = await gameSock.sendMessage(sender, {
    text: result.result,
    mentions: result.mention
      ? Array.isArray(result.mention) ? result.mention : [result.mention]
      : undefined
  }, { quoted: msg });

  const stillActive = global.activeGames.get(sender);
  if (stillActive && sent && sent.key && sent.key.id) {
    gameRules.updateLastMessageId(sender, sent);
  }

  if (REACTIVE_GAMES.includes(game.type)) {
    if (result.won) {
      await reactions.applyReaction(sock, sender, msg.key, '✅️');
    } else if (!result.gameOver) {
      await reactions.applyReaction(sock, sender, msg.key, '❌️');
    }
  }

  return true;
}

function matchesShape(gameType, text) {
  switch (gameType) {
    case 'hangman':
      return /^[A-Za-z]$/.test(text);
    case 'guess':
      return /^\d{1,3}$/.test(text);
    case 'trivia':
      return /^[A-Da-d1-4]$/.test(text);
    case 'riddle':
    case 'wordScramble':
    case 'anagram':
    case 'flag':
      return text.length > 0 && text.length < 60;
    case 'wordle':
      return /^[A-Za-z]{5}$/.test(text);
    case 'wordchain':
      return /^[A-Za-z]{2,30}$/.test(text);
    case 'eye':
      return /^[1-5]\s*[, ]\s*[1-5]$/.test(text);
    default:
      return false;
  }
}

function processGameText(gameType, sender, userJid, text) {
  switch (gameType) {
    case 'guess': {
      const asNumber = parseInt(text);
      if (isNaN(asNumber)) return null;
      return gameRules.processGuess(sender, userJid, text);
    }

    case 'trivia': {
      const map = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      const answer = map[text] || text.toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(answer)) return null;
      return gameRules.processTriviaAnswer(sender, userJid, answer);
    }

    case 'wordScramble':
      return gameRules.processWordScramble(sender, userJid, text);

    case 'riddle':
      return gameRules.processRiddle(sender, userJid, text);

    case 'flag':
      return gameRules.processFlagGuess(sender, userJid, text);

    case 'hangman':
      return require('../services/games/hangmanEngine').processGuess(sender, userJid, text);

    case 'anagram':
      return wordGames.processAnagram(sender, userJid, text);

    case 'wordle':
      return wordGames.processWordle(sender, userJid, text);

    case 'wordchain':
      return wordGames.processWordChain(sender, userJid, text);

    case 'eye':
      return eyeGame.processEye(sender, userJid, text);

    default:
      return null;
  }
}

module.exports = { routeGameAnswer };
export {};
