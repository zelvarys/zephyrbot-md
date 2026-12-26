const nvidiaClient = require('./nvidiaClient');

const COMMA_STARTERS = /^(?:and|but|or|nor|so|yet|for|because|since|although|though|while|whereas|which|who|whom|whose|that|where|when|if|unless|until|as|just|maybe|probably|especially|actually|basically|honestly|seriously|really|still|also|plus|then|anyway|besides|instead|otherwise|please|sorry|thanks)\b/;

function isNumericRange(before, after) {
  return /\d$/.test(before.trimEnd()) && /^\d/.test(after.trimStart());
}

function punctuationForDash(before, after) {
  const previous = before.trimEnd();
  const next = after.trimStart();

  if (!previous || !next) return '';
  if (/[.!?;:,]$/.test(previous)) return ' ';
  if (COMMA_STARTERS.test(next)) return ', ';
  if (/^["'“‘(\[]*[A-Z]/.test(next)) return '. ';
  return ', ';
}

function normalizeDashText(text, includeAscii) {
  if (typeof text !== 'string') return text;

  const replaceDash = (match, offset, source) => {
    const before = source.slice(0, offset);
    const after = source.slice(offset + match.length);

    if (!before || /\n[ \t]*$/.test(before)) return match;
    if (isNumericRange(before, after)) return match;
    return punctuationForDash(before, after);
  };

  let normalized = text.replace(/[ \t]*[\u2012\u2013\u2014\u2015][ \t]*/g, (match, offset, source) =>
    replaceDash(match, offset, source)
  );

  if (includeAscii) {
    normalized = normalized.replace(/[ \t]+-{1,2}[ \t]+/g, (match, offset, source) =>
      replaceDash(match, offset, source)
    );
  }

  return normalized;
}

function normalizeDashPunctuation(text) {
  if (typeof text !== 'string') return text;

  const codeBlocks = [];
  const protectedText = text.replace(/```[\s\S]*?```|`[^`\n]*`/g, (match) => {
    codeBlocks.push(match);
    return `\u0000CODE${codeBlocks.length - 1}\u0000`;
  });

  const normalized = normalizeDashText(protectedText, true);
  return normalized.replace(/\u0000CODE(\d+)\u0000/g, (_, index) => codeBlocks[Number(index)]);
}

function sanitizeAiText(text) {
  if (typeof text !== 'string') return text;
  return normalizeDashText(text, false);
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
  normalizeDashPunctuation,
  generateText,
  generateChatMessages,
  generateChatbotText,
  generateImageText,
  generateAudioText
};

export {};
