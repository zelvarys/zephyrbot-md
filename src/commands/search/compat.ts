const defineCmd = require('../utilityCommands/define');
const weatherCmd = require('../utilityCommands/weather');

module.exports = [
  {
    name: 'define',
    aliases: ['dict', 'meaning'],
    category: 'Search',
    description: 'Look up a word definition',
    usage: 'define <word>',
    order: 1,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      defineCmd.handle(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'weather',
    aliases: ['forecast'],
    category: 'Search',
    description: 'Check the weather for a city',
    usage: 'weather <city>',
    order: 2,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      weatherCmd.handle(sock, msg, sender, userJid, fullText)
  }
];

export {};
