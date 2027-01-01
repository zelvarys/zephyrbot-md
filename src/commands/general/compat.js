const stickerCmd = require('../utilityCommands/sticker');
const userCommands = require('../userCommands');
const otherCommands = require('../otherCommands');

module.exports = [
  {
    name: 'sticker',
    category: 'General',
    description: 'Create a sticker from media',
    usage: 'sticker (reply to media)',
    order: 2,
    handler: ({ sock, msg, sender }) =>
      stickerCmd.handle(sock, msg, sender)
  },
  {
    name: 'username',
    category: 'Adventure',
    description: 'Set or reset your display username',
    usage: ['username <username>', 'username reset'],
    order: 4,
    handler: ({ sock, msg, sender, userJid, args }) =>
      userCommands.username(sock, msg, sender, userJid, args)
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
    category: 'General',
    description: 'Show owner contact information',
    usage: 'owner',
    order: 8,
    handler: ({ sock, msg, sender }) =>
      otherCommands.ownerInfo(sock, msg, sender)
  }
];
