const gameRegistry = require('../gameCommands/registry');

module.exports = [
  {
    name: 'hotseat',
    category: 'Games',
    description: 'Start a hotseat lobby',
    usage: 'hotseat',
    order: 1,
    handler: ({ sock, msg, sender, userJid }) =>
      gameRegistry.hotseat(sock, msg, sender, userJid)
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
    usage: ['ttt start @user', 'ttt bot'],
    order: 5,
    handler: ({ sock, msg, sender, userJid, args }) =>
      gameRegistry.tictactoe(sock, msg, sender, userJid, args)
  }
];
