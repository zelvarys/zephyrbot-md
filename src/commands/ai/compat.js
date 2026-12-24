const ai = require('../aiCommands');

module.exports = [
  {
    name: 'chatbot',
    category: 'Owner',
    description: 'Replies automatically in chats.',
    usage: 'chatbot on/off',
    ownerOnly: true,
    order: 1,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.chatbot(sock, msg, sender, userJid, args)
  },
  {
    name: 'mood',
    category: 'AI',
    description: 'Set the group AI mood',
    usage: 'mood <roast|chill>',
    order: 2,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.mood(sock, msg, sender, userJid, args)
  }
];
