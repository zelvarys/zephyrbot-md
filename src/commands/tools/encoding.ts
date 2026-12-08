import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getQuotedText } = require('../../utils/messageHelpers');

const MORSE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
  H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
  O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
  V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.',
  '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-',
  '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.',
  '$': '...-..-', '@': '.--.-.'
};

const REVERSE_MORSE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE).map(([character, code]) => [code, character])
);

function readText(ctx: CommandContext, start: number): string {
  return (ctx.args.slice(start).join(' ').trim() || getQuotedText(ctx.msg).trim());
}

function usage(ctx: CommandContext, name: string, hint: string) {
  return replies.reply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.missingInput(`${name} ${hint}`, config.prefix)
  );
}

function send(ctx: CommandContext, text: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
}

function sendRaw(ctx: CommandContext, text: string) {
  return ctx.sock.sendMessage(ctx.sender, { text, raw: true }, { quoted: ctx.msg });
}

function encodeBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function decodeBase64(text: string): string {
  return Buffer.from(text, 'base64').toString('utf8');
}

function encodeMorse(text: string): string {
  return text
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      [...word]
        .map((character) => MORSE[character])
        .filter(Boolean)
        .join(' ')
    )
    .join(' / ');
}

function decodeMorse(text: string): string {
  return text
    .trim()
    .replace(/\|/g, '/')
    .split('/')
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((code) => REVERSE_MORSE[code] || '?')
        .join('')
    )
    .join(' ');
}

const base64Command: CommandDefinition = {
  name: 'base64',
  category: 'Tools',
  description: 'Encode or decode base64 text',
  usage: 'base64 <encode|decode> <text>',
  order: 10,
  handler: async (ctx) => {
    const mode = (ctx.args[0] || '').toLowerCase();
    if (mode !== 'encode' && mode !== 'decode') {
      return usage(ctx, 'base64', '<encode|decode> <text>');
    }

    const text = readText(ctx, 1);
    if (!text) return usage(ctx, 'base64', '<encode|decode> <text>');
    if (text.length > 2000) return send(ctx, replies.invalidInput('Please keep it under 2000 characters.'));

    try {
      const result = mode === 'encode' ? encodeBase64(text) : decodeBase64(text);
      return sendRaw(ctx, result);
    } catch (err) {
      return send(ctx, replies.invalidInput('That does not look like valid base64 text.'));
    }
  }
};

const encodeCommand: CommandDefinition = {
  name: 'encode',
  category: 'Tools',
  description: 'Encode text as base64, hex, binary, or URL',
  usage: 'encode <base64|hex|binary|url> <text>',
  order: 11,
  handler: async (ctx) => {
    const format = (ctx.args[0] || '').toLowerCase();
    const formats = ['base64', 'hex', 'binary', 'url'];

    if (!formats.includes(format)) {
      return usage(ctx, 'encode', '<base64|hex|binary|url> <text>');
    }

    const text = readText(ctx, 1);
    if (!text) return usage(ctx, 'encode', '<base64|hex|binary|url> <text>');
    if (text.length > 2000) return send(ctx, replies.invalidInput('Please keep it under 2000 characters.'));

    let result: string;

    if (format === 'base64') {
      result = encodeBase64(text);
    } else if (format === 'hex') {
      result = Buffer.from(text, 'utf8').toString('hex');
    } else if (format === 'url') {
      result = encodeURIComponent(text);
    } else {
      result = [...Buffer.from(text, 'utf8')]
        .map((byte) => byte.toString(2).padStart(8, '0'))
        .join(' ');
    }

    return sendRaw(ctx, result);
  }
};

const morseCommand: CommandDefinition = {
  name: 'morse',
  category: 'Tools',
  description: 'Encode or decode Morse code',
  usage: 'morse <encode|decode> <text>',
  order: 12,
  handler: async (ctx) => {
    const mode = (ctx.args[0] || '').toLowerCase();
    if (mode !== 'encode' && mode !== 'decode') {
      return usage(ctx, 'morse', '<encode|decode> <text>');
    }

    const text = readText(ctx, 1);
    if (!text) return usage(ctx, 'morse', '<encode|decode> <text>');
    if (text.length > 2000) return send(ctx, replies.invalidInput('Please keep it under 2000 characters.'));

    const result = mode === 'encode' ? encodeMorse(text) : decodeMorse(text);
    return sendRaw(ctx, result);
  }
};

const urlencodeCommand: CommandDefinition = {
  name: 'urlencode',
  category: 'Tools',
  description: 'Encode or decode URL text',
  usage: 'urlencode <encode|decode> <text>',
  order: 13,
  handler: async (ctx) => {
    const mode = (ctx.args[0] || '').toLowerCase();
    if (mode !== 'encode' && mode !== 'decode') {
      return usage(ctx, 'urlencode', '<encode|decode> <text>');
    }

    const text = readText(ctx, 1);
    if (!text) return usage(ctx, 'urlencode', '<encode|decode> <text>');
    if (text.length > 2000) return send(ctx, replies.invalidInput('Please keep it under 2000 characters.'));

    try {
      const result = mode === 'encode' ? encodeURIComponent(text) : decodeURIComponent(text);
      return send(ctx, `*URL (${mode})*\n\`\`\`${result}\`\`\``);
    } catch (err) {
      return send(ctx, replies.invalidInput('That does not look like valid URL-encoded text.'));
    }
  }
};

module.exports = [base64Command, encodeCommand, morseCommand, urlencodeCommand];
