const config = require('../../config');
const sandbaseClient = require('./sandbaseClient');
const geminiClient = require('./geminiClient');

function hasGemini() {
  return Array.isArray(config.geminiApiKeys) && config.geminiApiKeys.length > 0;
}

function sanitizeAiText(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/[\u2014\u2015]/g, '-');
}

async function withFallback(sandbaseCall, geminiCall) {
  const result = await sandbaseCall();

  if (result) return sanitizeAiText(result);
  if (!hasGemini()) return null;

  return sanitizeAiText(await geminiCall());
}

async function generateText(prompt, generationConfig = {}) {
  return withFallback(
    () => sandbaseClient.generateText(prompt, generationConfig),
    () => geminiClient.generateText(prompt, generationConfig)
  );
}

async function generateChatbotText(prompt, generationConfig = {}) {
  return withFallback(
    () => sandbaseClient.generateChatbotText(prompt, generationConfig),
    () => geminiClient.generateChatbotText(prompt, generationConfig)
  );
}

async function generateImageText(buffer, mimeType, prompt, generationConfig = {}) {
  return withFallback(
    () => sandbaseClient.generateImageText(buffer, mimeType, prompt, generationConfig),
    () => geminiClient.generateImageText(buffer, mimeType, prompt, generationConfig)
  );
}

async function generateAudioText(buffer, mimeType, prompt, generationConfig = {}) {
  if (!hasGemini()) return null;
  return sanitizeAiText(await geminiClient.generateAudioText(buffer, mimeType, prompt, generationConfig));
}

module.exports = {
  sanitizeAiText,
  generateText,
  generateChatbotText,
  generateImageText,
  generateAudioText
};

export {};
