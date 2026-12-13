const ai = require('../aiCommands');

module.exports = [
  {
    name: 'summary',
    category: 'General',
    description: 'Summarize recent chat messages',
    usage: 'summary [count]',
    order: 1,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.summary(sock, msg, sender, userJid, args)
  }
];

export {};
