const config = require('../../config');
const sandbaseClient = require('./sandbaseClient');
const geminiClient = require('./geminiClient');

function hasGemini() {
  return Array.isArray(config.geminiApiKeys) && config.geminiApiKeys.length > 0;
}

async function withFallback(sandbaseCall, geminiCall) {
  const result = await sandbaseCall();

  if (result) return result;
  if (!hasGemini()) return null;

  return geminiCall();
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
  return geminiClient.generateAudioText(buffer, mimeType, prompt, generationConfig);
}

module.exports = {
  generateText,
  generateChatbotText,
  generateImageText,
  generateAudioText
};

export {};
