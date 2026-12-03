const userCommands = require('../userCommands');

module.exports = [
  {
    name: 'profile',
    aliases: ['me'],
    category: 'Adventure',
    description: 'Show a user profile',
    usage: 'profile [@user]',
    order: 1,
    handler: ({ sock, msg, sender, userJid }) =>
      userCommands.profile(sock, msg, sender, userJid)
  },
  {
    name: 'leaderboard',
    aliases: ['lb', 'top'],
    category: 'Adventure',
    description: 'Show the points leaderboard',
    usage: 'leaderboard [count]',
    order: 2,
    handler: ({ sock, msg, sender, args }) =>
      userCommands.leaderboard(sock, msg, sender, args)
  }
];
