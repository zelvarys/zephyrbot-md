const ai = require('../aiCommands');

module.exports = [
  {
    name: 'chatbot',
    aliases: ['chat'],
    category: 'AI',
    description: 'Toggle automatic chat replies',
    usage: 'chatbot on|off',
    order: 1,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.chatbot(sock, msg, sender, userJid, args)
  },
  {
    name: 'mood',
    aliases: ['personality', 'tone'],
    category: 'AI',
    description: 'Set the group AI mood',
    usage: 'mood <roast|chill>',
    order: 2,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.mood(sock, msg, sender, userJid, args)
  }
];
