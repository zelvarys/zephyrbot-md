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
  console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const geminiApiKeys = [
  process.env.GEMINI_API_KEY_1,
  process.env.GEMINI_API_KEY_2,
  process.env.GEMINI_API_KEY_3,
  process.env.GEMINI_API_KEY_4,
  process.env.GEMINI_API_KEY_5
].filter((key) => key && key !== 'your_gemini_api_key');

if (geminiApiKeys.length === 0) {
  console.error('❌ No valid Gemini API keys found. At least one is required.');
  process.exit(1);
}

const dailyAiLimit = Number.parseInt(process.env.DAILY_AI_LIMIT, 10);

if (!Number.isInteger(dailyAiLimit) || dailyAiLimit < 1) {
  console.error('❌ DAILY_AI_LIMIT must be a positive integer.');
  process.exit(1);
}

module.exports = {
  ownerNumber: process.env.OWNER_NUMBER,
  ownerLid: process.env.OWNER_LID,
  ownerName: process.env.OWNER_NAME,
  ownerNickname: process.env.OWNER_NICKNAME,
  ownerEmail: process.env.OWNER_EMAIL,
  ownerGithub: process.env.OWNER_GITHUB,
  ownerCountry: process.env.OWNER_COUNTRY,
  botName: process.env.BOT_NAME,
  botNumber: process.env.BOT_NUMBER,
  botVersion: process.env.BOT_VERSION,
  botRepositoryUrl: process.env.BOT_REPOSITORY_URL,
  botHost: process.env.BOT_HOST || '',
  prefix: process.env.BOT_PREFIX,
  adminPassword: process.env.ADMIN_PASSWORD,
  geminiApiKeys,
  dailyAiLimit,
  developers: (process.env.DEVELOPERS || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
};
export {};
