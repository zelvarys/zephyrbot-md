const userCommands = require('../userCommands');

module.exports = [
  {
    name: 'profile',
    category: 'Adventure',
    description: 'Show a user profile',
    usage: 'profile [@mention]',
    order: 1,
    handler: ({ sock, msg, sender, userJid }) =>
      userCommands.profile(sock, msg, sender, userJid)
  },
  {
    name: 'leaderboard',
    category: 'Adventure',
    description: 'Show the points leaderboard',
    usage: 'leaderboard [count]',
    order: 2,
    handler: ({ sock, msg, sender, userJid, args }) =>
      userCommands.leaderboard(sock, msg, sender, userJid, args)
  }
];
