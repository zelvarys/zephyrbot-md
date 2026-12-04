const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');
const util = require('util');

const execFilePromise = util.promisify(execFile);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }

  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f);

  const day =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);

  return { time, day };
}

function createZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { time, day } = dosDateTime();

  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const compressed = zlib.deflateRawSync(data);
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, end]);
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function createDocx(text) {
  const paragraphs = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      return `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`;
    })
    .join('');

  return createZip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
    },
    {
      name: 'word/document.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`
    }
  ]);
}

function columnName(index) {
  let value = index + 1;
  let name = '';

  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }

  return name;
}

function createXlsx(rows, sheetName = 'Sheet1') {
  const safeRows = Array.isArray(rows) ? rows : [];
  const sheetRows = safeRows
    .map((row, rowIndex) => {
      const cells = (Array.isArray(row) ? row : [row])
        .map((value, columnIndex) => {
          const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
        })
        .join('');

      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');

  return createZip([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="${escapeXml(sheetName).slice(0, 31) || 'Sheet1'}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`
    }
  ]);
}

function wrapText(text, maxLength) {
  const lines = [];

  for (const rawLine of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
    if (!rawLine) {
      lines.push('');
      continue;
    }

    let line = rawLine;

    while (line.length > maxLength) {
      let split = line.lastIndexOf(' ', maxLength);
      if (split <= 0) split = maxLength;
      lines.push(line.slice(0, split));
      line = line.slice(split).trimStart();
    }

    lines.push(line);
  }

  return lines;
}

function pdfEscape(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function createPdf(text, title = 'Document') {
  const lines = wrapText(text, 88);
  const perPage = 48;
  const pages = [];

  for (let i = 0; i < lines.length; i += perPage) {
    pages.push(lines.slice(i, i + perPage));
  }

  if (pages.length === 0) pages.push(['']);

  const objects = [];
  const pageObjectNumbers = [];
  const contentObjectNumbers = [];

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  let nextObject = 4;

  for (const pageLines of pages) {
    const pageNumber = nextObject++;
    const contentNumber = nextObject++;
    pageObjectNumbers.push(pageNumber);
    contentObjectNumbers.push(contentNumber);

    const content = [
      'BT',
      '/F1 11 Tf',
      '14 TL',
      '50 760 Td',
      ...pageLines.map((line) => `(${pdfEscape(line)}) Tj T*`),
      'ET'
    ].join('\n');

    objects[contentNumber] =
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`;
    objects[pageNumber] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNumber} 0 R >>`;
  }

  objects[2] =
    `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(' ')}] /Count ${pageObjectNumbers.length} >>`;

  const header = '%PDF-1.4\n';
  const parts = [header];
  const offsets = [0];
  let position = Buffer.byteLength(header);

  for (let i = 1; i < objects.length; i++) {
    const body = `${i} 0 obj\n${objects[i]}\nendobj\n`;
    offsets[i] = position;
    parts.push(body);
    position += Buffer.byteLength(body);
  }

  const xrefPosition = position;
  const xref = [
    `xref\n0 ${objects.length}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
  ].join('');

  const trailer = `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info << /Title (${pdfEscape(title)}) >> >>\nstartxref\n${xrefPosition}\n%%EOF\n`;

  parts.push(xref, trailer);

  return Buffer.from(parts.join(''));
}

function formatIcsDate(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return formatIcsDate(new Date());
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function createIcs({ title, start, end, description = '' }) {
  const startDate = formatIcsDate(start);
  const endDate = formatIcsDate(end || new Date(new Date(start || Date.now()).getTime() + 60 * 60 * 1000));
  const stamp = formatIcsDate(new Date());
  const uid = `${Date.now()}-${Math.random().toString(16).slice(2)}@zephyrbot`;

  return Buffer.from([
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ZephyrBot//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${startDate}`,
    `DTEND:${endDate}`,
    `SUMMARY:${String(title || 'Event').replace(/[\r\n]/g, ' ')}`,
    `DESCRIPTION:${String(description || '').replace(/[\r\n]/g, '\\n')}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n'));
}

function createVcf(contacts) {
  const cards = contacts.map((contact) => {
    const name = String(contact.name || contact.phone || 'Contact').replace(/[\r\n]/g, ' ');
    const phone = String(contact.phone || '').replace(/[^\d+]/g, '');

    return [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${name}`,
      phone ? `TEL;TYPE=CELL:${phone}` : '',
      'END:VCARD'
    ].filter(Boolean).join('\r\n');
  });

  return Buffer.from(`${cards.join('\r\n')}\r\n`);
}

function createBarChartSvg(values, labels = [], title = 'Chart') {
  const width = 800;
  const height = 500;
  const padding = 60;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;
  const max = Math.max(...values.map((value) => Number(value) || 0), 1);
  const slot = chartWidth / Math.max(values.length, 1);
  const barWidth = Math.max(12, slot * 0.6);

  const bars = values.map((value, index) => {
    const numeric = Math.max(0, Number(value) || 0);
    const barHeight = (numeric / max) * (chartHeight - 30);
    const x = padding + index * slot + (slot - barWidth) / 2;
    const y = height - padding - barHeight;
    const label = labels[index] || String(index + 1);

    return [
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" fill="#2563eb" rx="4"/>`,
      `<text x="${(x + barWidth / 2).toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" font-size="14" fill="#111827">${escapeXml(numeric)}</text>`,
      `<text x="${(x + barWidth / 2).toFixed(1)}" y="${(height - padding + 22).toFixed(1)}" text-anchor="middle" font-size="13" fill="#374151">${escapeXml(label)}</text>`
    ].join('');
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="${padding}" y="34" font-size="22" font-family="sans-serif" font-weight="bold" fill="#111827">${escapeXml(title)}</text>
<line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="#9ca3af"/>
${bars}
</svg>`;
}

function createTableSvg(rows, title = 'Table') {
  const safeRows = Array.isArray(rows) ? rows : [];
  const columns = Math.max(...safeRows.map((row) => (Array.isArray(row) ? row.length : 1)), 1);
  const columnWidth = Math.min(220, Math.max(100, Math.floor(760 / columns)));
  const rowHeight = 34;
  const width = columnWidth * columns + 80;
  const height = rowHeight * (safeRows.length + 1) + 100;

  const cells = safeRows.map((row, rowIndex) => {
    const values = Array.isArray(row) ? row : [row];

    return values.map((value, columnIndex) => {
      const x = 40 + columnIndex * columnWidth;
      const y = 70 + rowIndex * rowHeight;
      const fill = rowIndex === 0 ? '#dbeafe' : '#ffffff';

      return [
        `<rect x="${x}" y="${y}" width="${columnWidth}" height="${rowHeight}" fill="${fill}" stroke="#cbd5e1"/>`,
        `<text x="${x + 8}" y="${y + 22}" font-size="13" font-family="sans-serif" fill="#111827">${escapeXml(String(value).slice(0, 28))}</text>`
      ].join('');
    }).join('');
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="40" y="38" font-size="22" font-family="sans-serif" font-weight="bold" fill="#111827">${escapeXml(title)}</text>
${cells}
</svg>`;
}

function createTextSvg(text, title = 'HTML') {
  const lines = wrapText(String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 70);
  const width = 900;
  const height = Math.max(220, 110 + lines.length * 24);

  const body = lines.map((line, index) => {
    return `<text x="50" y="${100 + index * 24}" font-size="16" font-family="sans-serif" fill="#111827">${escapeXml(line)}</text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="50" y="48" font-size="24" font-family="sans-serif" font-weight="bold" fill="#111827">${escapeXml(title)}</text>
${body}
</svg>`;
}

async function svgToPng(svg, width, height) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zephyr-svg-'));
  const input = path.join(dir, 'input.svg');
  const output = path.join(dir, 'output.png');

  try {
    fs.writeFileSync(input, svg);

    const args = ['-o', output];
    if (width) args.push('-w', String(width));
    if (height) args.push('-h', String(height));
    args.push(input);

    await execFilePromise('rsvg-convert', args, { timeout: 60000, maxBuffer: 10 * 1024 * 1024 });

    return fs.readFileSync(output);
  } finally {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      // Best-effort cleanup.
    }
  }
}

module.exports = {
  createZip,
  createDocx,
  createXlsx,
  createPdf,
  createIcs,
  createVcf,
  createBarChartSvg,
  createTableSvg,
  createTextSvg,
  svgToPng,
  escapeXml
};
