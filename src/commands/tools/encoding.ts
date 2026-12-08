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

const ENCODING_FORMATS = ['base64', 'hex', 'binary', 'url'];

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
  const compact = text.replace(/\s+/g, '');
  if (!compact || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
    throw new Error('Invalid base64');
  }
  return Buffer.from(compact, 'base64').toString('utf8');
}

function decodeHex(text: string): string {
  const compact = text.replace(/\s+/g, '');
  if (!compact || compact.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(compact)) {
    throw new Error('Invalid hex');
  }
  return Buffer.from(compact, 'hex').toString('utf8');
}

function decodeBinary(text: string): string {
  const compact = text.replace(/\s+/g, '');
  if (!compact || compact.length % 8 !== 0 || !/^[01]+$/.test(compact)) {
    throw new Error('Invalid binary');
  }
  const bytes = (compact.match(/.{8}/g) || []).map((byte) => parseInt(byte, 2));
  return Buffer.from(bytes).toString('utf8');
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

const encodeCommand: CommandDefinition = {
  name: 'encode',
  category: 'Tools',
  description: 'Encode text as base64, hex, binary, or URL',
  usage: 'encode <base64|hex|binary|url> <text>',
  order: 11,
  handler: async (ctx) => {
    const format = (ctx.args[0] || '').toLowerCase();
    if (!ENCODING_FORMATS.includes(format)) {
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

const decodeCommand: CommandDefinition = {
  name: 'decode',
  category: 'Tools',
  description: 'Decode base64, hex, binary, or URL text',
  usage: 'decode <base64|hex|binary|url> <text>',
  order: 12,
  handler: async (ctx) => {
    const format = (ctx.args[0] || '').toLowerCase();

    if (!ENCODING_FORMATS.includes(format)) {
      return usage(ctx, 'decode', '<base64|hex|binary|url> <text>');
    }

    const text = readText(ctx, 1);
    if (!text) return usage(ctx, 'decode', '<base64|hex|binary|url> <text>');
    if (text.length > 2000) return send(ctx, replies.invalidInput('Please keep it under 2000 characters.'));

    try {
      let result: string;

      if (format === 'base64') {
        result = decodeBase64(text);
      } else if (format === 'hex') {
        result = decodeHex(text);
      } else if (format === 'url') {
        result = decodeURIComponent(text);
      } else {
        result = decodeBinary(text);
      }

      return sendRaw(ctx, result);
    } catch (err) {
      return send(ctx, replies.invalidInput(`That does not look like valid ${format} text.`));
    }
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

module.exports = [encodeCommand, decodeCommand, morseCommand];
