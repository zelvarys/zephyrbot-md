const ai = require('../aiCommands');
const stickerCmd = require('../utilityCommands/sticker');
const revealCmd = require('../utilityCommands/reveal');
const userCommands = require('../userCommands');
const otherCommands = require('../otherCommands');

module.exports = [
  {
    name: 'chatbot',
    aliases: ['bot', 'chat'],
    category: 'General',
    description: 'Toggle automatic chat replies',
    usage: 'chatbot on|off',
    order: 1,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.chatbot(sock, msg, sender, userJid, args)
  },
  {
    name: 'sticker',
    aliases: ['s'],
    category: 'General',
    description: 'Create a sticker from media',
    usage: 'sticker (reply to media)',
    order: 2,
    handler: ({ sock, msg, sender }) =>
      stickerCmd.handle(sock, msg, sender)
  },
  {
    name: 'reveal',
    aliases: ['vv'],
    category: 'General',
    description: 'Reveal a view-once message',
    usage: 'reveal (reply to a view-once message)',
    order: 3,
    handler: ({ sock, msg, sender }) =>
      revealCmd.handle(sock, msg, sender)
  },
  {
    name: 'register',
    category: 'General',
    description: 'Register a username',
    usage: 'register <username>',
    order: 4,
    handler: ({ sock, msg, sender, userJid, args }) =>
      userCommands.register(sock, msg, sender, userJid, args)
  },
  {
    name: 'feedback',
    category: 'General',
    description: 'Send feedback to the owner',
    usage: 'feedback <message>',
    order: 5,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      userCommands.feedback(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'help',
    aliases: ['h', 'menu'],
    category: 'General',
    description: 'Show the command menu',
    usage: 'help',
    order: 6,
    handler: ({ sock, sender }) =>
      otherCommands.help(sock, sender)
  },
  {
    name: 'ping',
    category: 'General',
    description: 'Measure bot latency',
    usage: 'ping',
    order: 7,
    handler: ({ sock, msg, sender }) =>
      otherCommands.ping(sock, msg, sender)
  },
  {
    name: 'owner',
    aliases: ['info', 'dev'],
    category: 'General',
    description: 'Show owner contact information',
    usage: 'owner',
    order: 8,
    handler: ({ sock, msg, sender }) =>
      otherCommands.ownerInfo(sock, msg, sender)
  }
];
