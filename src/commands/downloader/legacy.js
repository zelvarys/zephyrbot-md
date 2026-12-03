const mediaCommands = require('../mediaCommands');

module.exports = [
  {
    name: 'download',
    aliases: ['dl'],
    category: 'Downloader',
    description: 'Download media from a supported URL',
    usage: 'download <url>',
    order: 1,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      mediaCommands.download(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'song',
    aliases: ['music', 'play'],
    category: 'Downloader',
    description: 'Download a song by name or URL',
    usage: 'song <name|url>',
    order: 2,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      mediaCommands.song(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'youtube',
    aliases: ['yt'],
    category: 'Downloader',
    description: 'Download from YouTube',
    usage: 'youtube <url>',
    order: 3,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      mediaCommands.youtube(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'tiktok',
    aliases: ['tt'],
    category: 'Downloader',
    description: 'Download from TikTok',
    usage: 'tiktok <url>',
    order: 4,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      mediaCommands.tiktok(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'facebook',
    aliases: ['fb'],
    category: 'Downloader',
    description: 'Download from Facebook',
    usage: 'facebook <url>',
    order: 5,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      mediaCommands.facebook(sock, msg, sender, userJid, fullText)
  }
];
