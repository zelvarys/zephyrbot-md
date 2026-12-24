require('dotenv').config();

// Reads required env vars and fails fast if any are missing.

const required = [
  'OWNER_NUMBER',
  'BOT_NAME',
  'BOT_NUMBER',
  'BOT_PREFIX',
  'BOT_VERSION',
  'BOT_REPOSITORY_URL',
  'DAILY_AI_LIMIT'
];

const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error(`✗ Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const nvidiaApiKey = (process.env.NVIDIA_API_KEY || '').trim();
const nvidiaOmniModel = (process.env.NVIDIA_OMNI_MODEL || '').trim() || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
const nvidiaFallbackModel = (process.env.NVIDIA_FALLBACK_MODEL || '').trim() || 'nvidia/nemotron-3.5-bolt-e4b';

if (!nvidiaApiKey) {
  console.error('✗ No AI provider configured. Set NVIDIA_API_KEY.');
  process.exit(1);
}

const dailyAiLimit = Number.parseInt(process.env.DAILY_AI_LIMIT, 10);

if (!Number.isInteger(dailyAiLimit) || dailyAiLimit < 1) {
  console.error('✗ DAILY_AI_LIMIT must be a positive integer.');
  process.exit(1);
}

module.exports = {
  ownerNumber: process.env.OWNER_NUMBER,
  ownerLid: process.env.OWNER_LID,
  botName: process.env.BOT_NAME,
  botNumber: process.env.BOT_NUMBER,
  botVersion: process.env.BOT_VERSION,
  botRepositoryUrl: process.env.BOT_REPOSITORY_URL,
  prefix: process.env.BOT_PREFIX,
  nvidiaApiKey,
  nvidiaOmniModel,
  nvidiaFallbackModel,
  dailyAiLimit
};
export {};
