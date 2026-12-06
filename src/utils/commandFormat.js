const config = require('../config');

const HEADER_START = '❒══〔 ✰ *';
const HEADER_END = '* ✰ 〕══❒';

function title(command, label) {
  const name = command ? `${config.prefix}${command}` : `${config.botName} MD`;
  const suffix = label ? ` ${String(label).toUpperCase()}` : '';
  return `${HEADER_START}${name}${suffix}${HEADER_END}`;
}

function normalizeLegacy(input) {
  let text = String(input ?? '');

  text = text.replace(/╔═══〔 ✰ \*(.+?)\* ✰ 〕═══❒/g, `${HEADER_START}$1${HEADER_END}`);
  text = text.replace(/┌─⊶\s*✧/g, '✧');

  let firstHeading = true;
  text = text.replace(/^✧ \*(.+?)\*(.*)$/gm, (_, heading, rest) => {
    const tail = String(rest || '').trim();

    if (firstHeading) {
      firstHeading = false;
      return tail;
    }

    return `*${heading}*${tail ? `\n${tail}` : ''}`;
  });

  text = text.replace(/^[╒╘]═+[╕╛]\s*$/gm, '');
  text = text.replace(/^┌─⊶\s*\*(.+?)\*\s*$/gm, '*$1*');
  text = text.replace(/^┌─⊶\s*$/gm, '');
  text = text.replace(/^└─+⊶\s*$/gm, '');
  text = text.replace(/^│\s?/gm, '');
  text = text.replace(/^║│\s?/gm, '');
  text = text.replace(/^║[╭╰]─+◆\s*$/gm, '');
  text = text.replace(/^╚═+❒\s*$/gm, '');
  text = text.replace(/▸/g, '•');
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

function inferLabel(text) {
  const value = String(text || '').trim();

  if (!value) return '';
  if (value.startsWith('❌')) return 'ERROR';
  if (/^(I couldn't|I can't|You don't|Only |That command|Please |Use )/i.test(value)) return 'ERROR';
  if (/^(✅|🔇|🔊|📌|🎉|👍|☑️)/u.test(value)) return 'DONE';
  return 'RESULT';
}

function format(command, text, label) {
  const value = normalizeLegacy(text);
  if (!value || value.startsWith('❒══')) return value;
  return `${title(command, label || inferLabel(value))}\n\n${value}`;
}

const LITERAL_USAGE_OPTIONS = new Set([
  'on', 'off', 'enable', 'disable', 'enabled', 'disabled', 'true', 'false',
  'public', 'private', 'add', 'remove', 'del', 'delete', 'list', 'start',
  'end', 'bot', 'clear', 'reset', 'show', 'set', 'kick', 'warn', 'mute',
  'unmute', 'promote', 'demote', 'approve', 'reject', 'accept', 'decline',
  'open', 'close', 'lock', 'unlock', 'yes', 'no', 'encode', 'decode',
  'all', 'max', 'stop', 'play', 'pause', 'next', 'prev', 'roast', 'chill'
]);

function formatUsageOption(option) {
  const value = String(option || '').trim();
  if (!value) return '';
  if (LITERAL_USAGE_OPTIONS.has(value.toLowerCase())) return value;
  if (/^\d+[a-zA-Z]+$/.test(value)) return value;
  return `<${value}>`;
}

function expandAngle(text) {
  const match = text.match(/<([^<>]*)>/);

  if (!match || !match[1].includes('|')) {
    return [text];
  }

  const index = text.indexOf(match[0]);
  const head = text.slice(0, index);
  const tail = text.slice(index + match[0].length);

  return match[1]
    .split('|')
    .map((option) => option.trim())
    .filter(Boolean)
    .flatMap((option) => expandAngle(`${head}${formatUsageOption(option)}${tail}`));
}

function expandUsage(text) {
  const optional = text.match(/\[([^\[\]]*)\]/);

  if (optional) {
    const index = text.indexOf(optional[0]);
    const head = text.slice(0, index);
    const tail = text.slice(index + optional[0].length);
    const inner = optional[1].trim();

    return [
      ...expandUsage(`${head}${tail}`),
      ...expandUsage(`${head}<${inner}>${tail}`)
    ];
  }

  return expandAngle(text);
}

function usageLines(usage) {
  if (!usage) return [];
  const values = Array.isArray(usage) ? usage : [usage];
  const lines = [];

  for (const value of values) {
    for (const expanded of expandUsage(String(value).trim())) {
      const tokens = expanded.split(/\s+/).filter(Boolean);
      const index = tokens.findIndex((token) => /^[a-zA-Z]+\/[a-zA-Z]+$/.test(token));
      const variants = index === -1
        ? [tokens]
        : tokens[index]
            .split('/')
            .map((option) => [
              ...tokens.slice(0, index),
              formatUsageOption(option),
              ...tokens.slice(index + 1)
            ]);

      for (const variant of variants) {
        const line = variant.join(' ').trim();
        if (line && !lines.includes(line)) lines.push(line);
      }
    }
  }

  return lines;
}

function panel(command, options = {}) {
  const {
    label = 'STATUS',
    fields = {},
    description = '',
    body = '',
    usage = ''
  } = options;

  const content = [];

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    content.push(`*${key}:* ${value}`);
  }

  if (description) {
    if (content.length) content.push('');
    content.push(String(description).trim());
  }

  if (body) {
    if (content.length) content.push('');
    content.push(String(body).trim());
  }

  const usageBlock = usageLines(usage);
  if (usageBlock.length) {
    if (content.length) content.push('');
    content.push('*Usage:*', ...usageBlock);
  }

  return normalizeLegacy([title(command, label), '', ...content].join('\n'));
}

function wrapSocket(sock, command) {
  const original = sock.sendMessage.bind(sock);

  const sendMessage = async (jid, content, options) => {
    if (!content || typeof content !== 'object' || Array.isArray(content)) {
      return original(jid, content, options);
    }

    if (typeof content.text === 'string') {
      return original(jid, { ...content, text: format(command, content.text) }, options);
    }

    if (typeof content.caption === 'string') {
      return original(jid, { ...content, caption: format(command, content.caption) }, options);
    }

    return original(jid, content, options);
  };

  return new Proxy(sock, {
    get(target, property) {
      if (property === 'sendMessage') return sendMessage;
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    }
  });
}

async function send(sock, msg, sender, command, text, label) {
  return sock.sendMessage(sender, { text: format(command, text, label) }, { quoted: msg });
}

module.exports = {
  title,
  normalizeLegacy,
  format,
  panel,
  wrapSocket,
  send
};
