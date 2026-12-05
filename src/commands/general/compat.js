const stickerCmd = require('../utilityCommands/sticker');
const userCommands = require('../userCommands');
const otherCommands = require('../otherCommands');

module.exports = [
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
