const deleteCmd = require('../utilityCommands/delete');
const ownerCommands = require('../ownerCommands');
const otherCommands = require('../otherCommands');

module.exports = [
  {
    name: 'delete',
    aliases: ['del'],
    category: 'Owner',
    description: 'Delete a bot message',
    usage: 'delete (reply to a bot message)',
    order: 1,
    ownerOnly: true,
    handler: ({ sock, msg, sender, userJid }) =>
      deleteCmd.handle(sock, msg, sender, userJid)
  },
  {
    name: 'broadcast',
    category: 'Owner',
    description: 'Broadcast a message to all groups',
    usage: 'broadcast <message>',
    order: 2,
    ownerOnly: true,
    handler: ({ sock, msg, sender, userJid, args, fullText }) =>
      ownerCommands.broadcast(sock, msg, sender, userJid, args, fullText)
  },
  {
    name: 'groups',
    category: 'Owner',
    description: 'List groups the bot is in',
    usage: 'groups',
    order: 3,
    ownerOnly: true,
    handler: ({ sock, msg, sender }) =>
      ownerCommands.groups(sock, msg, sender)
  },
  {
    name: 'mode',
    category: 'Owner',
    description: 'Set public or private mode',
    usage: 'mode <public|private>',
    order: 4,
    ownerOnly: true,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ownerCommands.mode(sock, msg, sender, userJid, args)
  },
  {
    name: 'restart',
    aliases: ['reboot'],
    category: 'Owner',
    description: 'Save data and restart the bot',
    usage: 'restart',
    order: 5,
    ownerOnly: true,
    handler: ({ sock, msg, sender }) =>
      ownerCommands.restart(sock, msg, sender)
  },
  {
    name: 'stats',
    category: 'Owner',
    description: 'Show bot statistics',
    usage: 'stats',
    order: 6,
    handler: ({ sock, sender }) =>
      otherCommands.stats(sock, sender)
  }
];
