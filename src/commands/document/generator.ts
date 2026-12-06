import type { CommandContext, CommandDefinition } from '../../types/command';

const fs = require('fs');
const os = require('os');
const path = require('path');
const util = require('util');
const { execFile } = require('child_process');
const axios = require('axios');

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { downloadQuotedMedia, extensionForMedia } = require('../../services/media/downloadHelpers');
const documents = require('../../services/documents/documentBuilder');
const geminiClient = require('../../services/ai/geminiClient');
const aiUsage = require('../../services/ai/aiUsage');

const execFilePromise = util.promisify(execFile);

const MIME_TYPES: Record<string, string> = {
  json: 'application/json',
  xml: 'application/xml',
  ics: 'text/calendar',
  txt: 'text/plain',
  csv: 'text/csv',
  html: 'text/html',
  py: 'text/x-python',
  cpp: 'text/x-c++src',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
  vcf: 'text/vcard',
  zip: 'application/zip',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg'
};

function missing(ctx: CommandContext, usage: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

async function textInput(ctx: CommandContext): Promise<string> {
  const direct = (ctx.fullText || '').trim();
  if (direct) return direct;

  const media = await downloadQuotedMedia(ctx.sock, ctx.msg);
  if (media?.type === 'document') return media.buffer.toString('utf8').trim();

  return '';
}

async function sendDocument(
  ctx: CommandContext,
  buffer: Buffer,
  fileName: string,
  extension: string,
  caption = ''
) {
  return ctx.sock.sendMessage(
    ctx.sender,
    {
      document: buffer,
      fileName,
      mimetype: MIME_TYPES[extension] || 'application/octet-stream',
      ...(caption ? { caption } : {})
    },
    { quoted: ctx.msg }
  );
}

async function sendSvg(ctx: CommandContext, svg: string, fileName: string, caption = '') {
  try {
    const png = await documents.svgToPng(svg);
    return ctx.sock.sendMessage(
      ctx.sender,
      { image: png, caption },
      { quoted: ctx.msg }
    );
  } catch (err) {
    return sendDocument(ctx, Buffer.from(svg), `${fileName}.svg`, 'svg', caption);
  }
}

function extractUrls(text: string): string[] {
  return [...new Set(String(text || '').match(/https?:\/\/[^\s]+/gi) || [])];
}

function fileNameFromUrl(url: string, fallback = 'file'): string {
  try {
    const parsed = new URL(url);
    const base = decodeURIComponent(path.basename(parsed.pathname));
    return base && base !== '/' ? base : fallback;
  } catch (err) {
    return fallback;
  }
}

async function fetchBuffer(url: string): Promise<{ buffer: Buffer; headers: any }> {
  const response = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 30000,
    maxContentLength: 50 * 1024 * 1024,
    maxBodyLength: 50 * 1024 * 1024
  });

  return { buffer: Buffer.from(response.data), headers: response.headers || {} };
}

function parseRows(text: string): any[][] {
  const trimmed = String(text || '').trim();

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : [parsed];

    return list.map((row: any) => {
      if (Array.isArray(row)) return row;
      if (row && typeof row === 'object') return Object.values(row);
      return [row];
    });
  }

  return trimmed
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split(/\s*[|,]\s*/));
}

function toCsv(rows: any[][]): string {
  return rows
    .map((row) => row.map((value) => {
      const text = String(value ?? '');
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }).join(','))
    .join('\n');
}

function jsonToXml(value: any, name = 'root', indent = ''): string {
  const tag = String(name).replace(/[^a-zA-Z0-9_.-]/g, '_') || 'item';

  if (value === null || value === undefined) return `${indent}<${tag}/>`;

  if (Array.isArray(value)) {
    return value.map((entry) => jsonToXml(entry, tag, indent)).join('\n');
  }

  if (typeof value === 'object') {
    const children = Object.entries(value)
      .map(([key, entry]) => jsonToXml(entry, key, `${indent}  `))
      .join('\n');

    return `${indent}<${tag}>\n${children}\n${indent}</${tag}>`;
  }

  return `${indent}<${tag}>${documents.escapeXml(value)}</${tag}>`;
}

function minifyHtml(text: string): string {
  return String(text)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function minifyPython(text: string): string {
  return String(text)
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
    .map((line) => line.replace(/\s+#.*$/, '').replace(/\s+$/, ''))
    .join('\n');
}

function minifyCpp(text: string): string {
  return String(text)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim())
    .join('\n');
}

function parseValues(text: string): number[] {
  return String(text || '')
    .split(/[\s,]+/)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
}

async function createCollage(ctx: CommandContext): Promise<Buffer | null> {
  const urls = extractUrls(ctx.fullText || '');
  const media = urls.length === 0 ? await downloadQuotedMedia(ctx.sock, ctx.msg) : null;
  const images: Buffer[] = [];

  if (media?.type === 'image') images.push(media.buffer);

  for (const url of urls.slice(0, 4)) {
    try {
      const downloaded = await fetchBuffer(url);
      images.push(downloaded.buffer);
    } catch (err) {
      // Skip images that cannot be downloaded.
    }
  }

  if (images.length === 0) return null;
  if (images.length === 1) return images[0];

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zephyr-collage-'));
  const files = images.map((buffer, index) => {
    const file = path.join(dir, `image-${index}.jpg`);
    fs.writeFileSync(file, buffer);
    return file;
  });
  const output = path.join(dir, 'collage.jpg');

  try {
    const inputs = files.flatMap((file) => ['-i', file]);
    const scaled = files.map((_, index) => {
      return `[${index}:v]scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2,setsar=1[v${index}]`;
    });
    const layout = files.length === 2
      ? '[v0][v1]hstack=inputs=2[out]'
      : files.length === 3
        ? '[v0][v1][v2]xstack=inputs=3:layout=0_0|w0_0|0_h0[out]'
        : '[v0][v1][v2][v3]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0[out]';

    await execFilePromise('ffmpeg', [
      '-y',
      ...inputs,
      '-filter_complex',
      [...scaled, layout].join(';'),
      '-map',
      '[out]',
      '-frames:v',
      '1',
      '-q:v',
      '3',
      output
    ], { timeout: 120000, maxBuffer: 10 * 1024 * 1024 });

    return fs.readFileSync(output);
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      // Best-effort cleanup.
    }
  }
}

const getfileCommand: CommandDefinition = {
  name: 'getfile',
  category: 'Document',
  description: 'Download a URL or replied media as a document',
  usage: 'getfile <url> (or reply to media)',
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (media) {
      const extension = extensionForMedia(media);
      return sendDocument(ctx, media.buffer, `file.${extension}`, extension);
    }

    const url = extractUrls(ctx.fullText || '')[0];

    if (!url) return missing(ctx, 'getfile <url> (or reply to media)');

    try {
      const { buffer, headers } = await fetchBuffer(url);
      const disposition = String(headers['content-disposition'] || '');
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const fileName = match ? match[1] : fileNameFromUrl(url, 'download');
      const extension = path.extname(fileName).slice(1).toLowerCase() || 'bin';

      return sendDocument(ctx, buffer, fileName, extension);
    } catch (err) {
      return failed(ctx, 'I could not download that file.');
    }
  }
};

const jsonCommand: CommandDefinition = {
  name: 'json',
  category: 'Document',
  description: 'Format JSON and send it as a file',
  usage: 'json <json> (or reply to a JSON file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'json <json> (or reply to a JSON file)');

    try {
      const formatted = JSON.stringify(JSON.parse(text), null, 2);
      return sendDocument(ctx, Buffer.from(formatted), 'data.json', 'json');
    } catch (err) {
      return failed(ctx, 'That is not valid JSON.');
    }
  }
};

const icsCommand: CommandDefinition = {
  name: 'ics',
  category: 'Document',
  description: 'Create a calendar event file',
  usage: 'ics <title> | <start> | <end> | <description>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'ics <title> | <start> | <end> | <description>');

    const [title, start, end, description] = text.split('|').map((part) => part.trim());
    const buffer = documents.createIcs({
      title: title || 'Event',
      start,
      end,
      description: description || ''
    });

    return sendDocument(ctx, buffer, 'event.ics', 'ics');
  }
};

const chartCommand: CommandDefinition = {
  name: 'chart',
  category: 'Document',
  description: 'Create a simple bar chart image',
  usage: 'chart [bar] <value1,value2,...>',
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();
    const values = parseValues(text.replace(/^bar\s+/i, ''));

    if (values.length === 0) return missing(ctx, 'chart [bar] <value1,value2,...>');

    const svg = documents.createBarChartSvg(values, [], 'Chart');
    return sendSvg(ctx, svg, 'chart');
  }
};

const collageCommand: CommandDefinition = {
  name: 'collage',
  category: 'Document',
  description: 'Combine up to four images into a collage',
  usage: 'collage <url1> <url2> ... (or reply to an image)',
  handler: async (ctx) => {
    try {
      const image = await createCollage(ctx);

      if (!image) {
        return replies.reply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          replies.invalidInput('Provide image URLs or reply to an image.')
        );
      }

      return ctx.sock.sendMessage(ctx.sender, { image }, { quoted: ctx.msg });
    } catch (err) {
      return failed(ctx, 'I could not create the collage.');
    }
  }
};

const xmlCommand: CommandDefinition = {
  name: 'xml',
  category: 'Document',
  description: 'Convert JSON to XML or format XML text',
  usage: 'xml <text>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('xml <text>', config.prefix, {
          body: 'Send JSON or XML text, or reply to a file.'
        })
      );
    }

    try {
      let output = text;

      if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
        output = `<?xml version="1.0" encoding="UTF-8"?>\n${jsonToXml(JSON.parse(text))}`;
      }

      return sendDocument(ctx, Buffer.from(output), 'data.xml', 'xml');
    } catch (err) {
      return failed(ctx, 'I could not convert that to XML.');
    }
  }
};

const zipCommand: CommandDefinition = {
  name: 'zip',
  category: 'Document',
  description: 'Zip replied media or downloaded URLs',
  usage: 'zip <url1> <url2> ... (or reply to media)',
  handler: async (ctx) => {
    const urls = extractUrls(ctx.fullText || '');
    const entries: any[] = [];

    if (urls.length === 0) {
      const media = await downloadQuotedMedia(ctx.sock, ctx.msg);
      if (!media) return missing(ctx, 'zip <url1> <url2> ... (or reply to media)');

      entries.push({
        name: `file.${extensionForMedia(media)}`,
        data: media.buffer
      });
    } else {
      for (const [index, url] of urls.slice(0, 20).entries()) {
        try {
          const { buffer } = await fetchBuffer(url);
          const base = fileNameFromUrl(url, `file-${index + 1}`);
          entries.push({ name: entries.some((entry) => entry.name === base) ? `${index + 1}-${base}` : base, data: buffer });
        } catch (err) {
          // Skip files that cannot be downloaded.
        }
      }
    }

    if (entries.length === 0) return failed(ctx, 'I could not download any files.');

    return sendDocument(ctx, documents.createZip(entries), 'files.zip', 'zip');
  }
};

const comhtmlCommand: CommandDefinition = {
  name: 'comhtml',
  category: 'Document',
  description: 'Minify HTML',
  usage: 'comhtml <html> (or reply to a file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'comhtml <html> (or reply to a file)');

    return sendDocument(ctx, Buffer.from(minifyHtml(text)), 'minified.html', 'html');
  }
};

const compyCommand: CommandDefinition = {
  name: 'compy',
  category: 'Document',
  description: 'Minify Python source',
  usage: 'compy <code> (or reply to a file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'compy <code> (or reply to a file)');

    return sendDocument(ctx, Buffer.from(minifyPython(text)), 'script.py', 'py');
  }
};

const comcppCommand: CommandDefinition = {
  name: 'comcpp',
  category: 'Document',
  description: 'Minify C++ source',
  usage: 'comcpp <code> (or reply to a file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'comcpp <code> (or reply to a file)');

    return sendDocument(ctx, Buffer.from(minifyCpp(text)), 'main.cpp', 'cpp');
  }
};

const csvCommand: CommandDefinition = {
  name: 'csv',
  category: 'Document',
  description: 'Convert JSON rows to CSV',
  usage: 'csv <json> (or reply to a JSON file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'csv <json> (or reply to a JSON file)');

    try {
      const rows = parseRows(text);
      return sendDocument(ctx, Buffer.from(toCsv(rows)), 'data.csv', 'csv');
    } catch (err) {
      return failed(ctx, 'That is not valid JSON rows.');
    }
  }
};

const diaryCommand: CommandDefinition = {
  name: 'diary',
  category: 'Document',
  description: 'Save or read a daily diary entry',
  usage: 'diary [text]',
  handler: async (ctx) => {
    const date = new Date().toISOString().split('T')[0];
    const dir = path.join(config.dataDir, 'diary');
    const file = path.join(dir, `${date}.txt`);
    const text = (ctx.fullText || '').trim();

    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    if (!text) {
      if (!fs.existsSync(file)) {
        return replies.reply(ctx.sock, ctx.msg, ctx.sender, `No diary entry for ${date} yet.`);
      }

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, fs.readFileSync(file, 'utf8'));
    }

    const entry = `[${new Date().toLocaleTimeString()}] ${text}\n`;
    fs.appendFileSync(file, entry);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `📔 Diary entry saved for ${date}.`
    );
  }
};

const excelCommand: CommandDefinition = {
  name: 'excel',
  category: 'Document',
  description: 'Create an Excel spreadsheet',
  usage: 'excel <text>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('excel <text>', config.prefix, {
          body: 'Send CSV or JSON rows, or reply to a file.'
        })
      );
    }

    try {
      const rows = parseRows(text);
      return sendDocument(ctx, documents.createXlsx(rows), 'spreadsheet.xlsx', 'xlsx');
    } catch (err) {
      return failed(ctx, 'I could not read those rows.');
    }
  }
};

const htmlCommand: CommandDefinition = {
  name: 'html',
  category: 'Document',
  description: 'Create a simple HTML page',
  usage: 'html <text> (or reply to a text file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'html <text> (or reply to a text file)');

    const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${documents.escapeXml(text.split('\n')[0].slice(0, 60))}</title></head>
<body><pre>${documents.escapeXml(text)}</pre></body>
</html>`;

    return sendDocument(ctx, Buffer.from(html), 'page.html', 'html');
  }
};

const html2imgCommand: CommandDefinition = {
  name: 'html2img',
  category: 'Document',
  description: 'Render text or simple HTML as an image',
  usage: 'html2img <text|html>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'html2img <text|html>');

    const svg = documents.createTextSvg(text, 'HTML preview');
    return sendSvg(ctx, svg, 'html-preview');
  }
};

const scanCommand: CommandDefinition = {
  name: 'scan',
  category: 'Document',
  description: 'Extract text and QR content from a replied image',
  usage: 'scan (reply to an image)',
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('scan', config.prefix, {
          body: 'Reply to the image you want to scan.'
        })
      );
    }

    if (media.type !== 'image') {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('That is not an image.')
      );
    }

    if (!aiUsage.canUse(ctx.userJid)) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        "You've reached your daily AI limit. Try again tomorrow!"
      );
    }

    try {
      const text = await geminiClient.generateImageText(
        media.buffer,
        media.quoted?.imageMessage?.mimetype || 'image/jpeg',
        'Extract all visible text from this image. If it contains a QR code or barcode, decode its content. Return only the extracted text or decoded content. If nothing is readable, say "No readable content detected."'
      );

      if (!text) return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());

      return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const pdfCommand: CommandDefinition = {
  name: 'pdf',
  category: 'Document',
  description: 'Create a PDF document',
  usage: 'pdf <text> (or reply to a text file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'pdf <text> (or reply to a text file)');

    const buffer = documents.createPdf(text, text.split('\n')[0].slice(0, 60));
    return sendDocument(ctx, buffer, 'document.pdf', 'pdf');
  }
};

const tableCommand: CommandDefinition = {
  name: 'table',
  category: 'Document',
  description: 'Create a table image from rows',
  usage: 'table <text>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('table <text>', config.prefix, {
          body: 'Send CSV or JSON rows, or reply to a file.'
        })
      );
    }

    try {
      const rows = parseRows(text);
      const svg = documents.createTableSvg(rows, 'Table');
      return sendSvg(ctx, svg, 'table');
    } catch (err) {
      return failed(ctx, 'I could not read those rows.');
    }
  }
};

const vcfCommand: CommandDefinition = {
  name: 'vcf',
  category: 'Document',
  description: 'Create a contacts file',
  usage: 'vcf <name> | <phone>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'vcf <name> | <phone>');

    const contacts = text
      .split(/\r?\n/)
      .map((line) => line.split(/\s*[|,]\s*/))
      .filter((parts) => parts.length >= 2)
      .map((parts) => ({ name: parts[0], phone: parts.slice(1).join(' ') }));

    if (contacts.length === 0) return failed(ctx, 'Use one contact per line: name | phone.');

    return sendDocument(ctx, documents.createVcf(contacts), 'contacts.vcf', 'vcf');
  }
};

const wordCommand: CommandDefinition = {
  name: 'word',
  category: 'Document',
  description: 'Create a .docx Word document',
  usage: 'word <text> (or reply to a text file)',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) return missing(ctx, 'word <text> (or reply to a text file)');

    return sendDocument(ctx, documents.createDocx(text), 'document.docx', 'docx');
  }
};

module.exports = [
  getfileCommand,
  jsonCommand,
  icsCommand,
  chartCommand,
  collageCommand,
  xmlCommand,
  zipCommand,
  comhtmlCommand,
  compyCommand,
  csvCommand,
  diaryCommand,
  excelCommand,
  htmlCommand,
  html2imgCommand,
  comcppCommand,
  scanCommand,
  pdfCommand,
  tableCommand,
  vcfCommand,
  wordCommand
];

export {};
