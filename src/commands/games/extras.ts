import type { CommandContext, CommandDefinition } from '../../types/command';

const gameRules = require('../../utils/gameRules');
const wordGames = require('../../services/games/wordGames');
const soloGames = require('../gameCommands/soloGames');
const lobbyState = require('../../utils/lobbyState');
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
      `${question}\n\n> Reply with your choice.`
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

const endgameCommand: CommandDefinition = {
  name: 'endgame',
  category: 'Games',
  description: 'End all active games in this chat',
  usage: 'endgame',
  order: 14,
  handler: async (ctx) => {
    const ended: string[] = [];

    const activeGame = global.activeGames.get(ctx.sender);
    if (activeGame) {
      global.activeGames.delete(ctx.sender);
      ended.push(gameRules.gameLabel(activeGame.type));
    }

    const lobby = global.gameLobbies.get(ctx.sender);
    if (lobby) {
      await lobbyState.endGame(ctx.sender, lobby);
      ended.push(gameRules.gameLabel(lobby.gameType));
    }

    let endedTicTacToe = false;
    for (const [id, game] of global.tictactoeGames.entries()) {
      if (game.chatJid === ctx.sender) {
        global.tictactoeGames.delete(id);
        endedTicTacToe = true;
      }
    }
    if (endedTicTacToe) ended.push(gameRules.gameLabel('tictactoe'));

    const text = ended.length > 0
      ? `🛑 Ended active game${ended.length > 1 ? 's' : ''}: ${ended.join(', ')}.`
      : '✗ No active game to end in this chat.';

    return ctx.sock.sendMessage(ctx.sender, { text, raw: true }, { quoted: ctx.msg });
  }
};

module.exports = [
  wordchainCommand,
  wordleCommand,
  wyrCommand,
  hangmanCommand,
  numguessCommand,
  riddleCommand,
  triviaCommand,
  scrambleCommand,
  flagCommand,
  endgameCommand
];

export {};
