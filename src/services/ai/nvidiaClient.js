const config = require('../../config');

const BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MAX_TOKENS = 2048;
const MIN_MAX_TOKENS = 64;
const MAX_MAX_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 60000;

function chatEndpoint() {
  return `${BASE_URL}/chat/completions`;
}

function buildGenerationConfig(generationConfig = {}, defaultTemperature = 0.7) {
  const rawMax = Number.isInteger(generationConfig.maxOutputTokens)
    ? generationConfig.maxOutputTokens
    : DEFAULT_MAX_TOKENS;
  const rawTemperature = typeof generationConfig.temperature === 'number'
    ? generationConfig.temperature
    : defaultTemperature;

  return {
    maxTokens: Math.min(Math.max(rawMax, MIN_MAX_TOKENS), MAX_MAX_TOKENS),
    temperature: Math.min(Math.max(rawTemperature, 0), 2)
  };
}

function extractError(data, fallback) {
  const message = data?.error?.message || data?.message;
  return typeof message === 'string' ? message : fallback;
}

function extractContent(message) {
  const content = message?.content;
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';

  return content
    .map((part) => (typeof part === 'string' ? part : part?.text || ''))
    .join('')
    .trim();
}

async function tryModel(model, messages, generationConfig, defaultTemperature) {
  if (!config.nvidiaApiKey) return null;

  const { maxTokens, temperature } = buildGenerationConfig(generationConfig, defaultTemperature);

  try {
    const response = await fetch(chatEndpoint(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.nvidiaApiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxTokens,
        temperature,
        top_p: 0.95,
        stream: false,
        chat_template_kwargs: { enable_thinking: false }
      }),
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
      console.error(`NVIDIA API error (${model}, ${response.status}): ${extractError(data, raw.slice(0, 200))}`);
      return null;
    }

    const content = extractContent(data?.choices?.[0]?.message);
    if (!content) {
      console.error(`NVIDIA API returned an empty response (${model}).`);
      return null;
    }

    return content;
  } catch (err) {
    console.error(`NVIDIA request error (${model}):`, err.message);
    return null;
  }
}

async function completeText(messages, generationConfig, defaultTemperature) {
  const models = [config.nvidiaOmniModel];
  if (config.nvidiaFallbackModel && config.nvidiaFallbackModel !== config.nvidiaOmniModel) {
    models.push(config.nvidiaFallbackModel);
  }

  for (const model of models) {
    const result = await tryModel(model, messages, generationConfig, defaultTemperature);
    if (result) return result;
  }

  return null;
}

function toMessages(input) {
  if (Array.isArray(input)) return input;
  return [{ role: 'user', content: String(input ?? '') }];
}

function attachImage(messages, buffer, mimeType) {
  const imagePart = {
    type: 'image_url',
    image_url: {
      url: `data:${mimeType || 'image/jpeg'};base64,${Buffer.from(buffer).toString('base64')}`
    }
  };

  const normalized = messages.map((message) => ({
    ...message,
    content: Array.isArray(message.content)
      ? message.content.map((part) => ({ ...part }))
      : message.content
  }));

  let index = normalized.length - 1;
  while (index >= 0 && normalized[index].role !== 'user') index--;

  if (index < 0) {
    normalized.push({ role: 'user', content: [imagePart] });
    return normalized;
  }

  const current = normalized[index].content;
  const parts = Array.isArray(current)
    ? [...current]
    : [{ type: 'text', text: String(current ?? '') }];

  parts.push(imagePart);
  normalized[index] = { ...normalized[index], content: parts };
  return normalized;
}

async function generateText(prompt, generationConfig = {}) {
  return completeText(
    [{ role: 'user', content: prompt }],
    generationConfig,
    0.7
  );
}

async function generateChatMessages(messages, generationConfig = {}) {
  return completeText(
    toMessages(messages),
    { temperature: 0.8, ...generationConfig },
    0.8
  );
}

async function generateChatbotText(prompt, generationConfig = {}) {
  return generateChatMessages(prompt, generationConfig);
}

async function generateImageText(buffer, mimeType, prompt, generationConfig = {}) {
  return tryModel(
    config.nvidiaOmniModel,
    attachImage(toMessages(prompt), buffer, mimeType),
    { temperature: 0.2, ...generationConfig },
    0.2
  );
}

async function generateAudioText(buffer, mimeType, prompt, generationConfig = {}) {
  return tryModel(
    config.nvidiaOmniModel,
    [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        {
          type: 'audio_url',
          audio_url: {
            url: `data:${mimeType || 'audio/mpeg'};base64,${Buffer.from(buffer).toString('base64')}`
          }
        }
      ]
    }],
    { temperature: 0.2, ...generationConfig },
    0.2
  );
}

module.exports = {
  generateText,
  generateChatMessages,
  generateChatbotText,
  generateImageText,
  generateAudioText
};
