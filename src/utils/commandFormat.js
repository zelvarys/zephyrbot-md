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
  return `${title(command, label || inferLabel(value))}\n${value}`;
}

function usageLines(usage) {
  if (!usage) return [];
  const values = Array.isArray(usage) ? usage : [usage];
  return values.map((line) => String(line).trim()).filter(Boolean);
}

function panel(command, options = {}) {
  const {
    label = 'STATUS',
    fields = {},
    description = '',
    body = '',
    usage = ''
  } = options;

  const lines = [title(command, label)];

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    lines.push(`*${key}:* ${value}`);
  }

  if (description) {
    lines.push('', String(description).trim());
  }

  if (body) {
    lines.push('', String(body).trim());
  }

  const usageBlock = usageLines(usage);
  if (usageBlock.length) {
    lines.push('', '*Usage:*', ...usageBlock);
  }

  return normalizeLegacy(lines.join('\n'));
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
