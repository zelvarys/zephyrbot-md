const ai = require('../aiCommands');

module.exports = [
  {
    name: 'tts',
    category: 'Media',
    description: 'Convert text to a voice note',
    usage: 'tts <text>',
    order: 1,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      ai.tts(sock, msg, sender, userJid, fullText)
  }
];
