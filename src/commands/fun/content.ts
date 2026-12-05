import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');
const { load } = require('../../utils/contentLoader');

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function send(ctx: CommandContext, text: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, text);
}

type TextContent = 'proverbs' | 'compliments' | 'roasts' | 'truths';

function localCommand(
  name: string,
  description: string,
  contentName: TextContent,
  order: number
): CommandDefinition {
  return {
    name,
    category: 'Fun',
    description,
    order,
    handler: async (ctx) => {
      const items = load(contentName) as string[];
      if (!Array.isArray(items) || items.length === 0) {
        return send(ctx, replies.unavailable());
      }
      return send(ctx, pick(items));
    }
  };
}

const adviceCommand: CommandDefinition = {
  name: 'advice',
  category: 'Fun',
  description: 'Get a random piece of advice',
  order: 20,
  handler: async (ctx) => {
    const response = await getJson('https://api.adviceslip.com/advice');
    const advice = response.success ? (response.data as any)?.slip?.advice : null;
    if (!advice) return send(ctx, replies.unavailable());
    return send(ctx, `*Advice*\n${advice}`);
  }
};

const jokeCommand: CommandDefinition = {
  name: 'joke',
  category: 'Fun',
  description: 'Get a random joke',
  order: 21,
  handler: async (ctx) => {
    const response = await getJson(
      'https://v2.jokeapi.dev/joke/Any?blacklistFlags=nsfw,religious,political,racist,sexist,explicit'
    );
    const data = response.success ? (response.data as any) : null;

    if (!data || data.error) return send(ctx, replies.unavailable());

    const text = data.type === 'single' ? data.joke : `${data.setup}\n\n${data.delivery}`;
    return send(ctx, `*Joke*\n${text}`);
  }
};

const quoteCommand: CommandDefinition = {
  name: 'quote',
  category: 'Fun',
  description: 'Get a random quote',
  order: 22,
  handler: async (ctx) => {
    const response = await getJson('https://zenquotes.io/api/random');
    const quote = response.success ? (response.data as any)?.[0] : null;

    if (!quote?.q) return send(ctx, replies.unavailable());

    return send(ctx, `*Quote*\n"${quote.q}"\n\n- ${quote.a || 'Unknown'}`);
  }
};

const factCommand: CommandDefinition = {
  name: 'fact',
  category: 'Fun',
  description: 'Get a random fact',
  order: 23,
  handler: async (ctx) => {
    const response = await getJson(
      'https://uselessfacts.jsph.pl/api/v2/facts/random?language=en'
    );
    const fact = response.success ? (response.data as any)?.text : null;
    if (!fact) return send(ctx, replies.unavailable());
    return send(ctx, `*Fact*\n${fact}`);
  }
};

const proverbCommand = localCommand('proverb', 'Get a random proverb', 'proverbs', 24);
const complimentCommand = localCommand('compliment', 'Compliment someone', 'compliments', 25);
const roastCommand = localCommand('roast', 'Playfully roast someone', 'roasts', 26);
const truthCommand = localCommand('truth', 'Ask a truth question', 'truths', 27);

const numberfactCommand: CommandDefinition = {
  name: 'numberfact',
  category: 'Fun',
  description: 'Get facts about a number',
  usage: 'numberfact [number]',
  order: 28,
  handler: async ({ sock, msg, sender, args }: CommandContext) => {
    const parsed = parseInt(args[0], 10);
    const number = Number.isFinite(parsed)
      ? Math.max(1, Math.abs(parsed))
      : Math.floor(Math.random() * 10000) + 1;

    if (number > 1000000000) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('Please use a number below one billion.')
      );
    }

    const divisors: number[] = [];
    for (let i = 1; i <= Math.sqrt(number); i++) {
      if (number % i === 0) {
        divisors.push(i);
        if (i !== number / i) divisors.push(number / i);
      }
    }
    divisors.sort((a, b) => a - b);

    const isPrime = number > 1 && divisors.length === 2;
    const isSquare = Math.sqrt(number) % 1 === 0;
    const parity = number % 2 === 0 ? 'even' : 'odd';
    const binary = number.toString(2);
    const hex = number.toString(16).toUpperCase();

    const lines = [
      `*Number:* ${number}`,
      `*Parity:* ${parity}`,
      `*Prime:* ${isPrime ? 'Yes' : 'No'}`,
      `*Perfect Square:* ${isSquare ? 'Yes' : 'No'}`,
      `*Divisors:* ${divisors.length}`,
      `*Binary:* ${binary}`,
      `*Hexadecimal:* ${hex}`
    ];

    return replies.reply(sock, msg, sender, `*NUMBER FACT*\n${lines.join('\n')}`);
  }
};

module.exports = [
  adviceCommand,
  jokeCommand,
  quoteCommand,
  factCommand,
  proverbCommand,
  complimentCommand,
  roastCommand,
  truthCommand,
  numberfactCommand
];
