import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { renderSmallAscii } = require('../../utils/asciiArt');

const asciiCommand: CommandDefinition = {
  name: 'ascii',
  category: 'Tools',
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

    const art = renderSmallAscii(text);
    return replies.plainReply(sock, msg, sender, `\`\`\`\n${art}\n\`\`\``);
  }
};

module.exports = [asciiCommand];
