const gameRegistry = require('../gameCommands/registry');

module.exports = [
  {
    name: 'bombshell',
    category: 'Games',
    description: 'Start a bombshell lobby',
    usage: 'bombshell',
    order: 3,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.bombshell(sock, msg, sender, userJid)
  },
  {
    name: 'cluster',
    category: 'Games',
    description: 'Start a cluster lobby',
    usage: 'cluster',
    order: 4,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.cluster(sock, msg, sender, userJid)
  },
  {
    name: 'wordchain',
    category: 'Games',
    description: 'Start a word chain lobby',
    usage: 'wordchain',
    order: 6,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.wordchain(sock, msg, sender, userJid)
  },
  {
    name: 'tictactoe',
    aliases: ['ttt'],
    category: 'Games',
    description: 'Play tic-tac-toe',
    usage: ['ttt start @user', 'ttt bot', 'ttt end'],
    order: 5,
    handler: ({ sock, msg, sender, userJid, args }) =>
      gameRegistry.tictactoe(sock, msg, sender, userJid, args)
  }
];
