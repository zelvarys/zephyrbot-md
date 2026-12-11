import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');
const { renderBlockAscii } = require('../../utils/asciiArt');

const asciiCommand: CommandDefinition = {
  name: 'ascii',
  category: 'Fun',
  description: 'Turn text into ASCII art',
  usage: 'ascii <text>',
  order: 32,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const text = (fullText || '').trim();

    if (!text) {
      return replies.reply(sock, msg, sender, replies.missingInput('ascii <text>', config.prefix));
    }

    if (text.length > 40) {
      return replies.reply(sock, msg, sender, replies.invalidInput('Please keep it under 40 characters.'));
    }

    const art = renderBlockAscii(text);
    return replies.plainReply(sock, msg, sender, `\`\`\`\n${art}\n\`\`\``);
  }
};

const waifuCommand: CommandDefinition = {
  name: 'waifu',
  category: 'Fun',
  description: 'Get a random waifu image',
  order: 33,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const response = await getJson('https://nekos.best/api/v2/waifu');
    const image = response.success ? (response.data as any)?.results?.[0]?.url : null;

    if (!image) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    try {
      return await sock.sendMessage(sender, { image: { url: image }, caption: '*Waifu*' }, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, image);
    }
  }
};

module.exports = [asciiCommand, waifuCommand];
