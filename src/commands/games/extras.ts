import type { CommandContext, CommandDefinition } from '../../types/command';

const gameRules = require('../../utils/gameRules');
const wordGames = require('../../services/games/wordGames');
const eyeGame = require('../../services/games/eyeGame');
const soloGames = require('../gameCommands/soloGames');
const { load } = require('../../utils/contentLoader');
const replies = require('../../utils/replyHelpers');

async function startGame(
  ctx: CommandContext,
  starter: (chatJid: string, bot: any, userJid: string) => string
) {
  const text = starter(ctx.sender, ctx.bot, ctx.userJid);
  const sent = await ctx.sock.sendMessage(ctx.sender, { text }, { quoted: ctx.msg });
  gameRules.attachGameMessageId(ctx.sender, sent);
  return sent;
}

const anagramCommand: CommandDefinition = {
  name: 'anagram',
  category: 'Games',
  description: 'Start an anagram word game',
  usage: 'anagram',
  order: 10,
  handler: (ctx) => startGame(ctx, wordGames.startAnagram)
};

const eyeCommand: CommandDefinition = {
  name: 'eye',
  category: 'Games',
  description: 'Play an odd-emoji eye test',
  usage: 'eye',
  order: 11,
  handler: (ctx) => startGame(ctx, eyeGame.startEye)
};

const wordchainCommand: CommandDefinition = {
  name: 'wordchain',
  category: 'Games',
  description: 'Start a word chain game',
  usage: 'wordchain',
  order: 12,
  handler: (ctx) => startGame(ctx, wordGames.startWordChain)
};

const wordleCommand: CommandDefinition = {
  name: 'wordle',
  category: 'Games',
  description: 'Start a Wordle game',
  usage: 'wordle',
  order: 13,
  handler: (ctx) => startGame(ctx, wordGames.startWordle)
};

function hintFor(game: any): string {
  switch (game.type) {
    case 'wordle': {
      const unrevealed = [0, 1, 2, 3, 4].filter((index) => !game.revealed.includes(index));

      if (unrevealed.length === 0) return 'I have already revealed every letter.';

      const position = unrevealed[Math.floor(Math.random() * unrevealed.length)];
      game.revealed.push(position);

      return `Hint: position ${position + 1} is *${game.word[position].toUpperCase()}*.`;
    }

    case 'anagram':
      return `Hint: the word starts with *${String(game.word).charAt(0).toUpperCase()}*.`;

    case 'wordchain':
      return `Hint: your next word must start with *${String(game.lastWord).slice(-1).toUpperCase()}*.`;

    case 'eye':
      game.hints = (game.hints || 0) + 1;
      if (game.hints === 1) return `Hint: the odd emoji is in row *${game.oddRow}*.`;
      return `Hint: the odd emoji is in column *${game.oddCol}*.`;

    case 'wordScramble':
      return `Hint: ${game.hint || 'look at the first letter.'}`;

    case 'guess':
      return 'Hint: the number is between 1 and 100.';

    case 'trivia':
      return `Hint: the answer starts with *${String(game.question?.answer || '?').charAt(0).toUpperCase()}*.`;

    case 'flag':
      return `Hint: the country starts with *${String(game.country).charAt(0).toUpperCase()}*.`;

    case 'riddle':
      return 'Hint: read the riddle slowly and think about the wording.';

    default:
      return 'There is no hint available for this game.';
  }
}

const hintCommand: CommandDefinition = {
  name: 'hint',
  category: 'Games',
  description: 'Get a hint for the active game',
  usage: 'hint',
  order: 14,
  handler: async (ctx) => {
    const game = global.activeGames.get(ctx.sender);

    if (!game) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        'There is no active game right now.'
      );
    }

    gameRules.touchGame(game);

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, hintFor(game));
  }
};

const wyrCommand: CommandDefinition = {
  name: 'wyr',
  category: 'Games',
  description: 'Ask a would-you-rather question',
  usage: 'wyr',
  order: 15,
  handler: async (ctx) => {
    const questions = load('wyr');
    const question = questions[Math.floor(Math.random() * questions.length)];

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✧ *WOULD YOU RATHER*\n\n${question}\n\n▸ Reply with your choice.`
    );
  }
};

const hangmanCommand: CommandDefinition = {
  name: 'hangman',
  category: 'Games',
  description: 'Start a hangman game',
  usage: 'hangman',
  order: 16,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.hangman(sock, msg, sender, userJid, bot)
};

const numguessCommand: CommandDefinition = {
  name: 'numguess',
  category: 'Games',
  description: 'Guess a number between 1 and 100',
  usage: 'numguess',
  order: 17,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.guess(sock, msg, sender, userJid, bot)
};

const riddleCommand: CommandDefinition = {
  name: 'riddle',
  category: 'Games',
  description: 'Solve a riddle',
  usage: 'riddle',
  order: 18,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.riddle(sock, msg, sender, userJid, bot)
};

const triviaCommand: CommandDefinition = {
  name: 'trivia',
  category: 'Games',
  description: 'Answer a trivia question',
  usage: 'trivia',
  order: 19,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.trivia(sock, msg, sender, userJid, bot)
};

const scrambleCommand: CommandDefinition = {
  name: 'scramble',
  category: 'Games',
  description: 'Unscramble a word',
  usage: 'scramble',
  order: 20,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.scramble(sock, msg, sender, userJid, bot)
};

const flagCommand: CommandDefinition = {
  name: 'flag',
  category: 'Games',
  description: 'Guess the country from its flag',
  usage: 'flag',
  order: 21,
  handler: ({ sock, msg, sender, userJid, bot }) =>
    soloGames.flag(sock, msg, sender, userJid, bot)
};

module.exports = [
  anagramCommand,
  eyeCommand,
  wordchainCommand,
  wordleCommand,
  hintCommand,
  wyrCommand,
  hangmanCommand,
  numguessCommand,
  riddleCommand,
  triviaCommand,
  scrambleCommand,
  flagCommand
];

export {};
