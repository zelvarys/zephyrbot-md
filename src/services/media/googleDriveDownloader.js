const USER_AGENT = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const REQUEST_TIMEOUT_MS = 300000;
const MAX_FILE_BYTES = 200 * 1024 * 1024;

const MIME_BY_EXT = {
  apk: 'application/vnd.android.package-archive',
  xapk: 'application/xapk-package-archive',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  mp4: 'video/mp4',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif'
};

const EXT_BY_MIME = Object.fromEntries(
  Object.entries(MIME_BY_EXT).map(([ext, mime]) => [mime, ext])
);

function getAttr(tag, name) {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(pattern);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function decodeHtml(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)));
}

function parseDriveUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    return { error: 'Please provide a valid Google Drive link.' };
  }

  const host = url.hostname.toLowerCase();
  if (!/(^|\.)google\.com$/.test(host)) {
    return { error: 'Please provide a Google Drive link.' };
  }

  if (/\/drive\/(?:u\/\d+\/)?folders\//i.test(url.pathname)) {
    return { error: 'Google Drive folders are not supported.' };
  }

  const pathMatch = url.pathname.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  const queryId = url.searchParams.get('id') || '';
  const id = pathMatch ? pathMatch[1] : (/^[a-zA-Z0-9_-]{10,}$/.test(queryId) ? queryId : '');

  if (!id) {
    return { error: 'Please provide a Google Drive file link.' };
  }

  const path = url.pathname.toLowerCase();
  if (host === 'docs.google.com' || path.startsWith('/document/') || path.startsWith('/spreadsheets/') || path.startsWith('/presentation/')) {
    const exportKind = path.startsWith('/spreadsheets/')
      ? { path: 'spreadsheets', format: 'xlsx' }
      : path.startsWith('/presentation/')
        ? { path: 'presentation', format: 'pptx' }
        : { path: 'document', format: 'docx' };

    return {
      id,
      url: `https://docs.google.com/${exportKind.path}/d/${encodeURIComponent(id)}/export?format=${exportKind.format}`
    };
  }

  return {
    id,
    url: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`
  };
}

function parseConfirmationForm(html) {
  const forms = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/gi) || [];
  const formHtml =
    forms.find((form) => /\bid\s*=\s*["']download-form["']/i.test(form)) ||
    forms.find((form) => /\baction\s*=\s*["'][^"']*\/download/i.test(form));

  if (!formHtml) return null;

  const openTag = (formHtml.match(/<form\b[^>]*>/i) || [''])[0];
  const action = decodeHtml(getAttr(openTag, 'action'));
  const method = (getAttr(openTag, 'method') || 'GET').toUpperCase();
  const inputs = {};

  const inputTags = formHtml.match(/<input\b[^>]*>/gi) || [];
  for (const tag of inputTags) {
    const name = getAttr(tag, 'name');
    if (!name) continue;
    inputs[name] = decodeHtml(getAttr(tag, 'value'));
  }

  return { action, method, inputs };
}

function buildConfirmationRequest(form, fallbackUrl) {
  const url = new URL(form.action || fallbackUrl, 'https://drive.usercontent.google.com/');

  for (const [key, value] of Object.entries(form.inputs)) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, value);
  }

  return {
    url: url.toString(),
    method: form.method === 'POST' ? 'POST' : 'GET'
  };
}

function extractHtmlError(html) {
  const errorMatch =
    html.match(/<[^>]+class=["'][^"']*uc-error-(?:caption|subcaption)[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
  if (errorMatch) {
    const text = decodeHtml(errorMatch[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text) return text;
  }

  if (/sign in|request access|ask for access|you need access/i.test(html)) {
    return 'This Google Drive file is not publicly accessible.';
  }

  return 'Google Drive did not return a downloadable file.';
}

function filenameFromDisposition(header) {
  if (!header) return '';

  const extended = header.match(/filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i);
  if (extended) {
    const raw = extended[1].trim().replace(/^"|"$/g, '');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  const plain = header.match(/filename\s*=\s*"([^"]+)"/i) || header.match(/filename\s*=\s*([^;]+)/i);
  return plain ? plain[1].trim() : '';
}

function mimeForFileName(fileName) {
  const match = String(fileName || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? MIME_BY_EXT[match[1]] || '' : '';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadFromResponse(response, fallbackUrl) {
  const disposition = response.headers.get('content-disposition') || '';
  if (disposition && /filename/i.test(disposition)) return response;

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    const html = await response.text();
    const form = parseConfirmationForm(html);

    if (form) {
      const confirmation = buildConfirmationRequest(form, fallbackUrl);
      const confirmed = await fetchWithTimeout(confirmation.url, {
        method: confirmation.method,
        headers: {
          'user-agent': USER_AGENT,
          'accept-language': 'en-US,en;q=0.9'
        },
        redirect: 'follow'
      });

      if (!confirmed.ok) {
        throw new Error(`Google Drive download failed (${confirmed.status})`);
      }

      const confirmedDisposition = confirmed.headers.get('content-disposition') || '';
      const confirmedType = (confirmed.headers.get('content-type') || '').toLowerCase();

      if (!confirmedDisposition && confirmedType.includes('text/html')) {
        const confirmedHtml = await confirmed.text();
        throw new Error(extractHtmlError(confirmedHtml));
      }

      return confirmed;
    }

    throw new Error(extractHtmlError(html));
  }

  if (!response.ok) {
    throw new Error(`Google Drive download failed (${response.status})`);
  }

  return response;
}

async function download(input) {
  const parsed = parseDriveUrl(input);
  if (parsed.error) {
    return { success: false, invalid: true, error: parsed.error };
  }

  try {
    const response = await fetchWithTimeout(parsed.url, {
      headers: {
        'user-agent': USER_AGENT,
        accept: '*/*',
        'accept-language': 'en-US,en;q=0.9'
      },
      redirect: 'follow'
    });

    if (!response.ok && !(response.headers.get('content-type') || '').includes('text/html')) {
      return { success: false, error: `Google Drive download failed (${response.status})` };
    }

    const finalResponse = await downloadFromResponse(response, parsed.url);
    const contentLength = Number(finalResponse.headers.get('content-length') || 0);

    if (contentLength > MAX_FILE_BYTES) {
      return { success: false, invalid: true, error: 'That Google Drive file is too large.' };
    }

    const buffer = Buffer.from(await finalResponse.arrayBuffer());

    if (!buffer.length) {
      return { success: false, error: 'Google Drive returned an empty file.' };
    }

    if (buffer.length > MAX_FILE_BYTES) {
      return { success: false, invalid: true, error: 'That Google Drive file is too large.' };
    }

    const dispositionName = filenameFromDisposition(finalResponse.headers.get('content-disposition') || '');
    const headerType = (finalResponse.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    let fileName = dispositionName;

    if (!fileName) {
      const extension = EXT_BY_MIME[headerType] || (parsed.url.includes('format=docx') ? 'docx' : parsed.url.includes('format=xlsx') ? 'xlsx' : parsed.url.includes('format=pptx') ? 'pptx' : 'bin');
      fileName = `drive-${parsed.id}.${extension}`;
    }

    const inferredType = mimeForFileName(fileName);
    const isGenericType = !headerType || headerType === 'application/octet-stream' || headerType === 'application/binary' || headerType === 'binary/octet-stream';
    const type = isGenericType ? inferredType || 'application/octet-stream' : headerType;

    if (!/\.[a-z0-9]+$/i.test(fileName)) {
      const extension = EXT_BY_MIME[type];
      if (extension) fileName = `${fileName}.${extension}`;
    }

    return {
      success: true,
      buffer,
      title: fileName,
      fileName,
      type
    };
  } catch (err) {
    return { success: false, error: err.message || 'Google Drive download failed.' };
  }
}

module.exports = { download, parseDriveUrl };
