import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getQuotedText } = require('../../utils/messageHelpers');

const ALGORITHMS = ['md5', 'sha1', 'sha256', 'sha512'];

const hashCommand: CommandDefinition = {
  name: 'hash',
  category: 'Tools',
  description: 'Hash text with a common algorithm',
  usage: 'hash [md5|sha1|sha256|sha512] <text>',
  order: 14,
  handler: async ({ sock, msg, sender, args, fullText }: CommandContext) => {
    let algorithm = 'sha256';
    let text = (fullText || getQuotedText(msg) || '').trim();

    if (ALGORITHMS.includes((args[0] || '').toLowerCase())) {
      algorithm = args[0].toLowerCase();
      text = (args.slice(1).join(' ').trim() || getQuotedText(msg).trim());
    }

    if (!text) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('hash [md5|sha1|sha256|sha512] <text>', config.prefix)
      );
    }

    if (text.length > 5000) {
      return replies.reply(sock, msg, sender, replies.invalidInput('Please keep it under 5000 characters.'));
    }

    const digest = crypto.createHash(algorithm).update(text, 'utf8').digest('hex');

    return replies.reply(
      sock,
      msg,
      sender,
      `*${algorithm.toUpperCase()}*\n\`\`\`${digest}\`\`\``
    );
  }
};

module.exports = [hashCommand];
