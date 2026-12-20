const USER_AGENT = 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const PAGE_TIMEOUT_MS = 30000;
const IMAGE_TIMEOUT_MS = 120000;
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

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

function getMetaContent(html, key) {
  const target = key.toLowerCase();
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const name = (getAttr(tag, 'property') || getAttr(tag, 'name')).toLowerCase();
    if (name === target) {
      return decodeHtml(getAttr(tag, 'content')).replace(/\\\//g, '/').trim();
    }
  }
  return '';
}

function findImageUrl(html, ogImage) {
  const normalizedHtml = html.replace(/\\\//g, '/').replace(/\\u002F/gi, '/');
  const hashMatch = ogImage.match(/\/([a-f0-9]{32})\.[a-z0-9]+/i);
  const hash = hashMatch ? hashMatch[1].toLowerCase() : '';
  const matches = normalizedHtml.match(/https:\/\/i\.pinimg\.com\/originals\/[^"'\s<>)]+/gi) || [];

  if (hash) {
    const matching = matches.find((url) => url.toLowerCase().includes(hash));
    if (matching) return matching;
  }

  if (ogImage) {
    if (ogImage.startsWith('//')) return `https:${ogImage}`;
    if (/^https?:\/\//i.test(ogImage)) return ogImage;
  }

  return matches[0] || '';
}

function mimeForExtension(url) {
  const pathname = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return String(url || '').toLowerCase();
    }
  })();

  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.webp')) return 'image/webp';
  if (pathname.endsWith('.gif')) return 'image/gif';
  if (pathname.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = PAGE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function inspect(url) {
  try {
    const response = await fetchWithTimeout(url, {
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-US,en;q=0.9'
      },
      redirect: 'follow'
    });

    if (!response.ok) {
      return { success: false, error: `Pinterest returned ${response.status}` };
    }

    const html = await response.text();
    const title = getMetaContent(html, 'og:title') || 'Pinterest';
    const ogImage = getMetaContent(html, 'og:image');
    const ogVideo = getMetaContent(html, 'og:video');
    const hasVideo = Boolean(
      ogVideo ||
      /pinimg\.com\/videos\//i.test(html) ||
      /"video_url"\s*:\s*"https?:/i.test(html)
    );

    const imageUrl = findImageUrl(html, ogImage);

    return {
      success: true,
      title,
      imageUrl,
      hasVideo,
      finalUrl: response.url
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

async function downloadImage(info) {
  if (!info || !info.imageUrl) {
    return { success: false, error: 'Pinterest image not found' };
  }

  try {
    const response = await fetchWithTimeout(
      info.imageUrl,
      {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          referer: 'https://www.pinterest.com/'
        },
        redirect: 'follow'
      },
      IMAGE_TIMEOUT_MS
    );

    if (!response.ok) {
      return { success: false, error: `Pinterest image returned ${response.status}` };
    }

    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const buffer = Buffer.from(await response.arrayBuffer());

    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
      return { success: false, error: 'Pinterest image was empty or too large' };
    }

    const type = contentType.startsWith('image/') ? contentType : mimeForExtension(info.imageUrl);

    return {
      success: true,
      buffer,
      title: info.title || 'Pinterest Image',
      type
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

module.exports = { inspect, downloadImage };
