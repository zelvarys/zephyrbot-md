const config = require('../../config');

const DEFAULT_MAX_TOKENS = 2048;
const MIN_MAX_TOKENS = 64;
const MAX_MAX_TOKENS = 8192;
const REQUEST_TIMEOUT_MS = 60000;

function chatEndpoint() {
  return `${String(config.sandbaseBaseUrl || 'https://api.sandbase.ai/v1').replace(/\/+$/, '')}/chat/completions`;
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
  return data?.error?.message || data?.message || fallback;
}

async function complete(messages, generationConfig = {}, defaultTemperature = 0.7) {
  if (!config.sandbaseApiKey) return null;

  const { maxTokens, temperature } = buildGenerationConfig(generationConfig, defaultTemperature);

  try {
    const response = await fetch(chatEndpoint(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.sandbaseApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: config.sandbaseModel,
        messages,
        max_tokens: maxTokens,
        temperature,
        reasoning_effort: 'none'
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    const raw = await response.text();
    let data = null;

    try {
      data = JSON.parse(raw);
    } catch (err) {
      data = null;
    }

    if (!response.ok) {
      console.error(`Sandbase API error (${response.status}): ${extractError(data, raw.slice(0, 200))}`);
      return null;
    }

    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      console.error('Sandbase API returned an empty response.');
      return null;
    }

    return content;
  } catch (err) {
    console.error('Sandbase request error:', err.message);
    return null;
  }
}

async function generateText(prompt, generationConfig = {}) {
  return complete(
    [{ role: 'user', content: prompt }],
    generationConfig
  );
}

async function generateChatbotText(prompt, generationConfig = {}) {
  return complete(
    [{ role: 'user', content: prompt }],
    { temperature: 0.8, ...generationConfig },
    0.8
  );
}

async function generateImageText(buffer, mimeType, prompt, generationConfig = {}) {
  return complete(
    [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${mimeType || 'image/jpeg'};base64,${Buffer.from(buffer).toString('base64')}`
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
  generateChatbotText,
  generateImageText
};

export {};
