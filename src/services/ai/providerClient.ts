const aiClient = require('./aiClient');

// Provider commands are personas over the existing Gemini client. This keeps
// one credential set and one rotation path while still giving each command a
// distinct voice.

type ProviderName = 'codex' | 'deepseek' | 'claude';

interface ProviderConfig {
  label: string;
  temperature: number;
  system: string;
}

const PROVIDERS: Record<ProviderName, ProviderConfig> = {
  codex: {
    label: 'Codex',
    temperature: 0.4,
    system: 'You are Codex, a precise software engineering assistant. Give correct, practical answers with short code examples when useful. Skip greetings and filler. Never use em dashes.'
  },
  deepseek: {
    label: 'DeepSeek',
    temperature: 0.5,
    system: 'You are DeepSeek, a careful reasoning assistant. Break problems down, be accurate, and explain the key steps without padding. Skip greetings and filler. Never use em dashes.'
  },
  claude: {
    label: 'Claude',
    temperature: 0.7,
    system: 'You are Claude, a thoughtful and clear writing assistant. Be warm but concise, organize ideas well, and avoid unnecessary preamble. Never use em dashes.'
  }
};

async function generate(provider: string, input: string): Promise<string | null> {
  const entry = PROVIDERS[provider as ProviderName];
  if (!entry) return null;

  const prompt = `${entry.system}

User: ${input}

Answer the user directly. No greeting, no preamble.`;

  return aiClient.generateText(prompt, { temperature: entry.temperature });
}

module.exports = { generate, PROVIDERS };

export {};
