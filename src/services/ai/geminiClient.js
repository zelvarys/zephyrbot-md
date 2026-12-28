const config = require('../../config');

const MODEL = 'gemini-3.5-flash-lite';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MAX_TOKENS = 2048;
const MIN_MAX_TOKENS = 64;
const MAX_MAX_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 60000;
const BLOCKED_RESPONSE = '⚠️ My safety settings prevented a response. Please try rephrasing.';
const SAFETY_FINISH_REASONS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'RECITATION'
]);

let nextKeyIndex = 0;

function buildGenerationConfig(generationConfig = {}, defaultTemperature = 0.7) {
  const rawMax = Number.isInteger(generationConfig.maxOutputTokens)
    ? generationConfig.maxOutputTokens
    : DEFAULT_MAX_TOKENS;
  const rawTemperature = typeof generationConfig.temperature === 'number'
    ? generationConfig.temperature
    : defaultTemperature;

  return {
    temperature: Math.min(Math.max(rawTemperature, 0), 2),
    maxOutputTokens: Math.min(Math.max(rawMax, MIN_MAX_TOKENS), MAX_MAX_TOKENS),
    topP: 0.95,
    thinkingConfig: { thinkingLevel: 'minimal' }
  };
}

function extractError(data, fallback) {
  const message = data?.error?.message || data?.message;
  return typeof message === 'string' ? message : fallback;
}

function extractContent(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';

  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
}

function isRetryableStatus(status, message) {
  if (status === 429 || status === 401 || status === 403 || status >= 500) return true;
  if (status === 400 && /api[ _-]?key|quota|billing/i.test(message)) return true;
  return false;
}

function contentToText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('');
  }
  if (content && typeof content === 'object' && typeof content.text === 'string') {
    return content.text;
  }
  return String(content ?? '');
}

function toGeminiPayload(input) {
  const messages = Array.isArray(input)
    ? input
    : [{ role: 'user', content: String(input ?? '') }];

  const systemParts = [];
  const contents = [];

  for (const entry of messages) {
    if (!entry) continue;

    const role = entry.role === 'assistant' || entry.role === 'model'
      ? 'model'
      : entry.role === 'system'
        ? 'system'
        : 'user';
    const text = contentToText(entry.content);
    if (!text.trim()) continue;

    if (role === 'system') {
      systemParts.push(text);
      continue;
    }

    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: '' }] });
  }

  const payload = { contents };
  if (systemParts.length > 0) {
    payload.systemInstruction = { parts: [{ text: systemParts.join('\n\n') }] };
  }
  return payload;
}

function attachInlineData(payload, buffer, mimeType) {
  if (!buffer) return;

  const part = {
    inlineData: {
      data: Buffer.from(buffer).toString('base64'),
      mimeType: mimeType || 'application/octet-stream'
    }
  };

  let target = null;
  for (let index = payload.contents.length - 1; index >= 0; index--) {
    if (payload.contents[index].role === 'user') {
      target = payload.contents[index];
      break;
    }
  }

  if (!target) {
    target = { role: 'user', parts: [] };
    payload.contents.push(target);
  }

  target.parts.push(part);
}

async function tryRequest(apiKey, payload, generationConfig) {
  try {
    const response = await fetch(`${API_BASE}/${MODEL}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({ ...payload, generationConfig }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const raw = await response.text();
    let data = null;

    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }

    if (!response.ok) {
      const message = extractError(data, raw.slice(0, 200));
      return {
        ok: false,
        blocked: false,
        retryable: isRetryableStatus(response.status, message),
        status: response.status,
        error: message
      };
    }

    const blockReason = data?.promptFeedback?.blockReason;
    const finishReason = data?.candidates?.[0]?.finishReason;
    if (blockReason || SAFETY_FINISH_REASONS.has(finishReason)) {
      return {
        ok: false,
        blocked: true,
        retryable: false,
        status: response.status,
        error: blockReason || finishReason || 'safety block'
      };
    }

    const text = extractContent(data);
    if (!text) {
      return {
        ok: false,
        blocked: false,
        retryable: true,
        status: response.status,
        error: 'empty response'
      };
    }

    return { ok: true, text, blocked: false, retryable: false };
  } catch (err) {
    return {
      ok: false,
      blocked: false,
      retryable: true,
      error: err?.message || 'request failed'
    };
  }
}

async function runWithRotation(payload, generationConfig) {
  const keys = config.geminiApiKeys || [];
  if (keys.length === 0) return { text: null, blocked: false };

  const start = nextKeyIndex % keys.length;

  for (let offset = 0; offset < keys.length; offset++) {
    const keyIndex = (start + offset) % keys.length;
    const result = await tryRequest(keys[keyIndex], payload, generationConfig);

    if (result.ok) {
      nextKeyIndex = (keyIndex + 1) % keys.length;
      return { text: result.text, blocked: false };
    }

    const suffix = result.status ? `, ${result.status}` : '';
    console.error(`Gemini API error (key ${keyIndex + 1}${suffix}): ${result.error}`);

    if (result.blocked) {
      nextKeyIndex = (start + 1) % keys.length;
      return { text: null, blocked: true };
    }

    if (!result.retryable) {
      nextKeyIndex = (start + 1) % keys.length;
      return { text: null, blocked: false };
    }
  }

  nextKeyIndex = (start + 1) % keys.length;
  return { text: null, blocked: false };
}

async function generateText(prompt, generationConfig = {}) {
  const payload = toGeminiPayload([{ role: 'user', content: String(prompt ?? '') }]);
  const result = await runWithRotation(
    payload,
    buildGenerationConfig(generationConfig, 0.7)
  );

  if (result.blocked) return BLOCKED_RESPONSE;
  return result.text || null;
}

async function generateChatMessages(messages, generationConfig = {}) {
  const payload = toGeminiPayload(messages);
  const result = await runWithRotation(
    payload,
    buildGenerationConfig({ temperature: 0.8, ...generationConfig }, 0.8)
  );

  return result.text || null;
}

async function generateChatbotText(prompt, generationConfig = {}) {
  return generateChatMessages(prompt, generationConfig);
}

async function generateImageText(buffer, mimeType, prompt, generationConfig = {}) {
  const payload = toGeminiPayload(prompt);
  attachInlineData(payload, buffer, mimeType || 'image/jpeg');

  const result = await runWithRotation(
    payload,
    buildGenerationConfig({ temperature: 0.2, ...generationConfig }, 0.2)
  );

  return result.text || null;
}

async function generateAudioText(buffer, mimeType, prompt, generationConfig = {}) {
  const payload = toGeminiPayload(prompt);
  attachInlineData(payload, buffer, mimeType || 'audio/mpeg');

  const result = await runWithRotation(
    payload,
    buildGenerationConfig({ temperature: 0.2, ...generationConfig }, 0.2)
  );

  return result.text || null;
}

module.exports = {
  generateText,
  generateChatMessages,
  generateChatbotText,
  generateImageText,
  generateAudioText
};
