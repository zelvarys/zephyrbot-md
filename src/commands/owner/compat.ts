const ownerCommands = require('../ownerCommands');
const otherCommands = require('../otherCommands');

module.exports = [
  {
    name: 'broadcast',
    category: 'Owner',
    description: 'Send a message to every active group the bot is in',
    usage: 'broadcast <message>',
    order: 12,
    ownerOnly: true,
    handler: ({ sock, msg, sender, userJid, args, fullText }) =>
      ownerCommands.broadcast(sock, msg, sender, userJid, args, fullText)
  },
  {
    name: 'mode',
    category: 'Owner',
    description: 'Set public or private mode',
    usage: 'mode <public|private>',
    order: 22,
    ownerOnly: true,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ownerCommands.mode(sock, msg, sender, userJid, args)
  },
  {
    name: 'restart',
    category: 'Owner',
    description: 'Save data and restart the bot',
    usage: 'restart',
    order: 27,
    ownerOnly: true,
    handler: ({ sock, msg, sender }) =>
      ownerCommands.restart(sock, msg, sender)
  },
  {
    name: 'stats',
    category: 'Bot',
    description: 'Show bot statistics',
    usage: 'stats',
    ownerOnly: true,
    sudoAllowed: true,
    order: 38,
    handler: ({ sock, sender }) =>
      otherCommands.stats(sock, sender)
  }
];

export {};
