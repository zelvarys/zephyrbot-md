import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?';

function buildPassword(length: number, simple: boolean): string {
  const charset = simple ? LETTERS + DIGITS : LETTERS + DIGITS + SYMBOLS;
  let password = '';

  for (let i = 0; i < length; i++) {
    password += charset[crypto.randomInt(0, charset.length)];
  }

  return password;
}

const passwordCommand: CommandDefinition = {
  name: 'password',
  category: 'Tools',
  description: 'Generate a random password',
  usage: 'password <length>',
  order: 15,
  handler: async ({ sock, msg, sender, args }: CommandContext) => {
    if (!args[0]) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('password <length>', config.prefix)
      );
    }

    const length = parseInt(args[0], 10);

    if (!Number.isFinite(length) || length < 8 || length > 64) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('Choose a length between 8 and 64 characters.')
      );
    }

    const simple = (args[1] || '').toLowerCase() === 'simple';
    const password = buildPassword(length, simple);

    return replies.rawReply(sock, msg, sender, password);
  }
};

module.exports = [passwordCommand];
