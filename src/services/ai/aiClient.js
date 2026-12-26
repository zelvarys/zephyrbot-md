const nvidiaClient = require('./nvidiaClient');

function sanitizeAiText(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/[\u2014\u2015]/g, '-');
}

async function generateText(prompt, generationConfig = {}) {
  const result = await nvidiaClient.generateText(prompt, generationConfig);
  return result ? sanitizeAiText(result) : null;
}

async function generateChatMessages(messages, generationConfig = {}) {
  const result = await nvidiaClient.generateChatMessages(messages, generationConfig);
  return result ? sanitizeAiText(result) : null;
}

async function generateChatbotText(prompt, generationConfig = {}) {
  const result = await nvidiaClient.generateChatbotText(prompt, generationConfig);
  return result ? sanitizeAiText(result) : null;
}

async function generateImageText(buffer, mimeType, prompt, generationConfig = {}) {
  const result = await nvidiaClient.generateImageText(buffer, mimeType, prompt, generationConfig);
  return result ? sanitizeAiText(result) : null;
}

async function generateAudioText(buffer, mimeType, prompt, generationConfig = {}) {
  const result = await nvidiaClient.generateAudioText(buffer, mimeType, prompt, generationConfig);
  return result ? sanitizeAiText(result) : null;
}

module.exports = {
  sanitizeAiText,
  generateText,
  generateChatMessages,
  generateChatbotText,
  generateImageText,
  generateAudioText
};

export {};
