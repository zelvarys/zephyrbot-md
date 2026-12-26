const ai = require('../aiCommands');

module.exports = [
  {
    name: 'chatbot',
    category: 'Bot',
    description: 'Replies automatically in chats.',
    usage: 'chatbot on/off',
    adminOnly: true,
    order: 29,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.chatbot(sock, msg, sender, userJid, args)
  }
];
