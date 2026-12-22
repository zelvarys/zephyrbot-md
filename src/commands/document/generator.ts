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
  txt: 'text/plain',
  csv: 'text/csv',
  html: 'text/html',
  py: 'text/x-python',
  pyc: 'application/x-python-code',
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

function missing(ctx: CommandContext, usage: string | string[], options = {}) {
  return replies.reply(
    ctx.sock,
    ctx.msg,
    ctx.sender,
    replies.missingInput(usage, config.prefix, options)
  );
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

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_HTML_BYTES = 1024 * 1024;

function pngFromResponse(response: any): Buffer {
  const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
  const buffer = Buffer.from(response.data);

  if (!contentType.startsWith('image/') || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('HTML renderer did not return a PNG image');
  }

  return buffer;
}

async function renderHtmlToPng(html: string): Promise<Buffer> {
  const providers = [
    () => axios.post(
      'https://screenshotapi.to/api/v1/public/html-to-image',
      { html, width: 1200, format: 'png', fullPage: true },
      {
        responseType: 'arraybuffer',
        timeout: 45000,
        maxContentLength: 15 * 1024 * 1024,
        headers: { 'Content-Type': 'application/json' }
      }
    ),
    () => axios.post(
      'https://hopshot.dev/api/v1/render',
      { html, width: 1200, height: 1600, format: 'png' },
      {
        responseType: 'arraybuffer',
        timeout: 45000,
        maxContentLength: 15 * 1024 * 1024,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  ];

  let lastError: any;
  for (const render of providers) {
    try {
      return pngFromResponse(await render());
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('HTML rendering failed');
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

function parseValues(text: string): number[] {
  return String(text || '')
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
}

async function readQuotedDocument(
  ctx: CommandContext,
  extensions: string[],
  usage: string,
  expected: string
): Promise<any> {
  const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

  if (!media) return { error: missing(ctx, usage) };
  if (media.type !== 'document') return { error: failed(ctx, `Reply to ${expected}.`) };

  const fileName = String(media.quoted?.documentMessage?.fileName || 'file');
  const extension = path.extname(fileName).slice(1).toLowerCase();

  if (!extensions.includes(extension)) {
    return { error: failed(ctx, `Reply to ${expected}.`) };
  }

  return {
    media,
    fileName,
    extension,
    text: media.buffer.toString('utf8')
  };
}

async function compileQuoted(
  ctx: CommandContext,
  options: {
    extensions: string[];
    usage: string;
    expected: string;
    extension: string;
    compile: (source: string, output: string) => Promise<void>;
  }
) {
  const input = await readQuotedDocument(ctx, options.extensions, options.usage, options.expected);
  if (input.error) return input.error;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zephyr-compile-'));
  const sourceName = path.basename(input.fileName || `source.${options.extensions[0]}`);
  const base = path.parse(sourceName).name || 'program';
  const sourcePath = path.join(dir, sourceName);
  const outputName = `${base}.${options.extension}`;
  const outputPath = path.join(dir, outputName);
  let compiled: Buffer;

  try {
    fs.writeFileSync(sourcePath, input.media.buffer);
    await options.compile(sourcePath, outputPath);
    compiled = fs.readFileSync(outputPath);
  } catch (err) {
    const failure: any = err;
    const details = String(failure?.stderr || failure?.stdout || failure?.message || '')
      .replaceAll(dir, '')
      .trim()
      .slice(-2500);

    return replies.plainReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✗ Compilation failed.${details ? `\n\n${details}` : ''}`
    );
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      // Best-effort cleanup.
    }
  }

  return sendDocument(ctx, compiled, outputName, options.extension);
}

function parseContacts(text: string): Array<{ name: string; phone: string }> {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separated = line.split(/\s*[|,]\s*/);

      if (separated.length >= 2) {
        return {
          name: separated[0].trim(),
          phone: separated.slice(1).join(' ').trim()
        };
      }

      const match = line.match(/^(.+?)\s+(\+?\d[\d\s-]*)$/);
      if (!match) return null;

      return { name: match[1].trim(), phone: match[2].trim() };
    })
    .filter((contact): contact is { name: string; phone: string } => {
      return Boolean(contact?.name && contact?.phone);
    });
}

const getfileCommand: CommandDefinition = {
  name: 'getfile',
  category: 'Document',
  description: 'Download a URL or media as a document',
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

const chartCommand: CommandDefinition = {
  name: 'chart',
  category: 'Document',
  description: 'Create a simple bar chart image',
  usage: 'chart <value1,value2,...>',
  handler: async (ctx) => {
    const text = (ctx.fullText || '').trim();
    const values = parseValues(text.replace(/^bar\s+/i, ''));

    if (values.length === 0) {
      return missing(ctx, 'chart <value1,value2,...>');
    }

    const svg = documents.createBarChartSvg(values, [], 'Chart');
    return sendSvg(ctx, svg, 'chart');
  }
};

const xmlCommand: CommandDefinition = {
  name: 'xml',
  category: 'Document',
  description: 'Convert JSON to XML or format XML',
  usage: 'xml (reply to a JSON or XML file)',
  handler: async (ctx) => {
    const input = await readQuotedDocument(
      ctx,
      ['json', 'xml'],
      'xml (reply to a JSON or XML file)',
      'a JSON (.json) or XML (.xml) file'
    );
    if (input.error) return input.error;

    try {
      let output = input.text;

      if (output.trim().startsWith('{') || output.trim().startsWith('[')) {
        output = `<?xml version="1.0" encoding="UTF-8"?>\n${jsonToXml(JSON.parse(output))}`;
      }

      return sendDocument(ctx, Buffer.from(output), 'data.xml', 'xml');
    } catch (err) {
      return failed(ctx, 'I could not convert that to XML.');
    }
  }
};

const compyCommand: CommandDefinition = {
  name: 'compy',
  category: 'Document',
  description: 'Compile Python files',
  usage: 'compy (reply a Python file)',
  handler: async (ctx) => {
    return compileQuoted(ctx, {
      extensions: ['py'],
      usage: 'compy (reply a Python file)',
      expected: 'a Python (.py) file',
      extension: 'pyc',
      compile: async (source, output) => {
        await execFilePromise(
          'python3',
          [
            '-c',
            'import py_compile,sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True)',
            source,
            output
          ],
          { timeout: 60000, maxBuffer: 10 * 1024 * 1024 }
        );
      }
    });
  }
};

const excelCommand: CommandDefinition = {
  name: 'excel',
  category: 'Document',
  description: 'Create an Excel file from CSV or JSON',
  usage: 'excel (reply to a CSV or JSON file)',
  handler: async (ctx) => {
    const input = await readQuotedDocument(
      ctx,
      ['csv', 'json'],
      'excel (reply to a CSV or JSON file)',
      'a CSV (.csv) or JSON (.json) file'
    );
    if (input.error) return input.error;

    try {
      const rows = parseRows(input.text);
      return sendDocument(ctx, documents.createXlsx(rows), 'spreadsheet.xlsx', 'xlsx');
    } catch (err) {
      return failed(ctx, 'I could not read those rows.');
    }
  }
};

const html2imgCommand: CommandDefinition = {
  name: 'html2img',
  category: 'Document',
  description: 'Render HTML as an image',
  usage: 'html2img (reply to an HTML file)',
  handler: async (ctx) => {
    const input = await readQuotedDocument(
      ctx,
      ['html', 'htm'],
      'html2img (reply to an HTML file)',
      'an HTML (.html) file'
    );
    if (input.error) return input.error;

    if (input.media.buffer.length > MAX_HTML_BYTES) {
      return failed(ctx, 'That HTML file is too large.');
    }

    try {
      const image = await renderHtmlToPng(input.text);
      return ctx.sock.sendMessage(
        ctx.sender,
        { image, raw: true },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not render that HTML file.');
    }
  }
};


const WANDBOX_API = 'https://wandbox.org/api';
let rustCompilerPromise: Promise<string> | null = null;

async function getRustCompiler(): Promise<string> {
  if (!rustCompilerPromise) {
    rustCompilerPromise = axios
      .get(`${WANDBOX_API}/list.json`, { timeout: 20000 })
      .then((response) => {
        const list = Array.isArray(response.data) ? response.data : [];
        const compilers = list
          .filter((entry: any) => entry?.name && String(entry?.language || '').toLowerCase() === 'rust')
          .sort((a: any, b: any) =>
            String(b.version || b.name).localeCompare(String(a.version || a.name), undefined, { numeric: true })
          );

        if (compilers.length === 0) throw new Error('No Rust compiler is available.');
        return String(compilers[0].name);
      })
      .catch((err) => {
        rustCompilerPromise = null;
        throw err;
      });
  }

  return rustCompilerPromise;
}

async function compileRustSource(source: string): Promise<{ compiler: string; output: string; warnings: string; error: string }> {
  const compiler = await getRustCompiler();
  const response = await axios.post(
    `${WANDBOX_API}/compile.json`,
    {
      compiler,
      code: source,
      stdin: '',
      'compiler-option-raw': '',
      'runtime-option-raw': ''
    },
    {
      timeout: 60000,
      maxContentLength: 5 * 1024 * 1024,
      headers: { 'Content-Type': 'application/json' }
    }
  );

  const result = response.data || {};
  const status = String(result.status ?? '1');
  const compilerMessage = String(result.compiler_error || result.compiler_message || '').trim();
  const programOutput = String(result.program_output || '');
  const programError = String(result.program_error || '').trim();

  if (status !== '0') {
    throw new Error(compilerMessage || programError || programOutput.trim() || `Rust exited with status ${status}.`);
  }

  return {
    compiler,
    output: programOutput,
    warnings: compilerMessage,
    error: programError
  };
}

const comcppCommand: CommandDefinition = {
  name: 'comcpp',
  category: 'Document',
  description: 'Compile C++ files',
  usage: 'comcpp (reply a C++ file)',
  handler: async (ctx) => {
    return compileQuoted(ctx, {
      extensions: ['cpp', 'cc', 'cxx', 'c++'],
      usage: 'comcpp (reply a C++ file)',
      expected: 'a C++ (.cpp) file',
      extension: 'out',
      compile: async (source, output) => {
        await execFilePromise(
          'g++',
          ['-std=c++17', '-O2', source, '-o', output],
          { timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
        );
      }
    });
  }
};


const comrustCommand: CommandDefinition = {
  name: 'comrust',
  category: 'Document',
  description: 'Compile and run Rust files',
  usage: 'comrust (reply a Rust file)',
  handler: async (ctx) => {
    const input = await readQuotedDocument(
      ctx,
      ['rs'],
      'comrust (reply a Rust file)',
      'a Rust (.rs) file'
    );
    if (input.error) return input.error;

    if (input.media.buffer.length > 512 * 1024) {
      return failed(ctx, 'That Rust file is too large.');
    }

    try {
      const result = await compileRustSource(input.text);
      const lines = [`Compiler: ${result.compiler}`];

      if (result.warnings) lines.push('', 'Warnings:', result.warnings);
      if (result.output.trim()) lines.push('', 'Output:', result.output.trimEnd());
      if (result.error) lines.push('', 'Stderr:', result.error);
      if (!result.output.trim() && !result.warnings && !result.error) {
        lines.push('', 'Compilation succeeded with no output.');
      }

      return sendDocument(ctx, Buffer.from(`${lines.join('\n')}\n`), 'rust-output.txt', 'txt');
    } catch (err) {
      const details = String((err as any)?.message || '')
        .replaceAll(os.tmpdir(), '')
        .trim()
        .slice(-2500);
      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✗ Compilation failed.${details ? `\n\n${details}` : ''}`
      );
    }
  }
};

const scanCommand: CommandDefinition = {
  name: 'scan',
  category: 'Document',
  description: 'Extract text and QR content from images',
  usage: 'scan (reply an image)',
  handler: async (ctx) => {
    const media = await downloadQuotedMedia(ctx.sock, ctx.msg);

    if (!media) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('scan (reply an image)', config.prefix)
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

      return replies.plainReply(ctx.sock, ctx.msg, ctx.sender, text);
    } catch (err) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }
  }
};

const vcfCommand: CommandDefinition = {
  name: 'vcf',
  category: 'Document',
  description: 'Create a formatted contacts file',
  usage: 'vcf <name> <number>',
  handler: async (ctx) => {
    const text = await textInput(ctx);
    if (!text) {
      return missing(ctx, 'vcf <name> <number>', {
        body: 'Add more contacts in a new line, e.g.\n/vcf name1 number1\nname2 number2'
      });
    }

    const contacts = parseContacts(text);
    if (contacts.length === 0) {
      return failed(ctx, 'Use one contact per line: Name Phone.');
    }

    return sendDocument(ctx, documents.createVcf(contacts), 'contacts.vcf', 'vcf');
  }
};

module.exports = [
  getfileCommand,
  chartCommand,
  xmlCommand,
  compyCommand,
  excelCommand,
  html2imgCommand,
  comcppCommand,
  comrustCommand,
  scanCommand,
  vcfCommand
];

export {};
