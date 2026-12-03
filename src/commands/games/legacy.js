const gameRegistry = require('../gameCommands/registry');

module.exports = [
  {
    name: 'games',
    category: 'Games',
    description: 'List available games',
    usage: 'games',
    order: 1,
    handler: ({ sock, msg, sender }) =>
      gameRegistry.showGames(sock, msg, sender)
  },
  {
    name: 'game',
    category: 'Games',
    description: 'Start a solo game',
    usage: 'game <type>',
    order: 2,
    handler: ({ sock, bot, msg, sender, userJid, args }) =>
      gameRegistry.startGame(sock, msg, sender, userJid, args, bot)
  },
  {
    name: 'bombshell',
    aliases: ['bs'],
    category: 'Games',
    description: 'Start a bombshell lobby',
    usage: 'bombshell',
    order: 3,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.bombshell(sock, msg, sender, userJid)
  },
  {
    name: 'cluster',
    aliases: ['cl'],
    category: 'Games',
    description: 'Start a cluster lobby',
    usage: 'cluster',
    order: 4,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.cluster(sock, msg, sender, userJid)
  },
  {
    name: 'tictactoe',
    aliases: ['ttt'],
    category: 'Games',
    description: 'Play tic-tac-toe',
    usage: 'tictactoe start|bot|end',
    order: 5,
    handler: ({ sock, msg, sender, userJid, args }) =>
      gameRegistry.tictactoe(sock, msg, sender, userJid, args)
  }
];
