const ai = require('../aiCommands');
const compressCmd = require('../utilityCommands/compress');
const qrcodeCmd = require('../utilityCommands/qrcode');
const userCommands = require('../userCommands');

module.exports = [
  {
    name: 'translate',
    category: 'Tools',
    description: 'Translate a replied message to English',
    usage: 'translate (reply to a message)',
    order: 1,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.translate(sock, msg, sender, userJid, args)
  },
  {
    name: 'compress',
    category: 'Tools',
    description: 'Compress media to save space',
    usage: 'compress (reply to media)',
    order: 2,
    handler: ({ sock, msg, sender }) =>
      compressCmd.handle(sock, msg, sender)
  },
  {
    name: 'qrcode',
    category: 'Tools',
    description: 'Generate a QR code',
    usage: 'qrcode <text> or qrcode <url>',
    order: 3,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      qrcodeCmd.handle(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'crypto',
    category: 'Tools',
    description: 'Look up a cryptocurrency price',
    usage: 'crypto <coin>',
    order: 4,
    handler: ({ sock, msg, sender, userJid, args }) =>
      userCommands.crypto(sock, msg, sender, userJid, args)
  },
  {
    name: 'tts',
    category: 'Tools',
    description: 'Convert text to a voice note',
    usage: 'tts <text>',
    order: 5,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      ai.tts(sock, msg, sender, userJid, fullText)
  }
];

export {};
