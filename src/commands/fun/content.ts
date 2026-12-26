import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');
const aiClient = require('../../services/ai/aiClient');
const { getJson } = require('../../services/external/httpClient');
const { load } = require('../../utils/contentLoader');
const { quotedTarget } = require('../../utils/replyTarget');
const { getQuotedText } = require('../../utils/messageHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const { stripMentions } = require('../../utils/jidHelpers');
const userModel = require('../../models/userModel');

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function send(ctx: CommandContext, text: string, quoteReplied = false) {
  return ctx.sock.sendMessage(
    ctx.sender,
    { text: String(text ?? '').trim(), raw: true },
    { quoted: quoteReplied ? quotedTarget(ctx) : ctx.msg }
  );
}

function formatProverb(entry: string): string {
  const match = String(entry || '').trim().match(/^([\s\S]*?)\s*\(([^()]+)\)\s*$/);
  if (!match) return String(entry || '').trim();
  return `"${match[1].trim()}"\n\n— ${match[2].trim()}`;
}

type TextContent = 'proverbs' | 'truths';

function localCommand(
  name: string,
  description: string,
  contentName: TextContent,
  order: number,
  format: (entry: string) => string = (entry) => entry,
  quoteReplied = false
): CommandDefinition {
  return {
    name,
    category: 'Fun',
    description,
    order,
    handler: async (ctx) => {
      const items = load(contentName) as string[];
      if (!Array.isArray(items) || items.length === 0) {
        return send(ctx, replies.unavailable(), quoteReplied);
      }
      return send(ctx, format(pick(items)), quoteReplied);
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
    if (!advice) return send(ctx, replies.unavailable(), true);
    return send(ctx, advice, true);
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

    return send(ctx, `"${quote.q}"\n\n— ${quote.a || 'Unknown'}`);
  }
};

function resolvedName(ctx: CommandContext, jid: string) {
  const participants = global.groupData?.[ctx.sender]?.participants;
  const participant = participants
    ? groupHelpers.findParticipant({ participants }, jid)
    : null;
  const contactName = participant ? groupHelpers.contactNameFor(participant) : '';

  if (contactName) return contactName;
  if (jid === ctx.userJid && groupHelpers.isUsableContactName(ctx.msg?.pushName)) {
    return ctx.msg.pushName.trim();
  }

  return userModel.getDisplayName(jid)
    || groupHelpers.participantName({ id: jid })
    || 'this person';
}

function roastTarget(ctx: CommandContext) {
  const mentioned = groupHelpers.mentionedJids(ctx.msg);
  const targetJid = mentioned[0] || groupHelpers.repliedParticipant(ctx.msg) || null;
  const rawInput = (ctx.fullText || '').trim();
  const input = stripMentions(rawInput);
  const said = getQuotedText(ctx.msg).trim().slice(0, 500);

  if (targetJid) {
    return { name: resolvedName(ctx, targetJid), said, context: input };
  }

  if (input || rawInput) {
    return { name: input || rawInput, said, context: '' };
  }

  return { name: resolvedName(ctx, ctx.userJid), said, context: '' };
}

const ROAST_UNAVAILABLE = "I can't generate a roast right now. Please try again in a bit.";

const roastCommand: CommandDefinition = {
  name: 'roast',
  category: 'Fun',
  description: 'Roast someone with AI',
  usage: 'roast [target] (or reply/mention)',
  order: 26,
  handler: async (ctx) => {
    const target = roastTarget(ctx);
    const system = 'You are a ruthless, sarcastic roast comedian. Write one short, brutal roast of the target in 1 to 3 sentences. Be rude, biting, dismissive, and genuinely funny. Make it specific to the target or to what they said. Address the target directly as "you" or refer to them naturally; do not state or repeat their name. Do not open with "Here is a roast", their name, or any label. Do not use em dashes, en dashes, or hyphens as punctuation; use commas or periods instead. Do not use slurs, hate speech, sexual content, threats, or attacks on protected characteristics.';
    const lines = [`Target: ${target.name}`];

    if (target.said) lines.push(`What they said: "${target.said}"`);
    if (target.context) lines.push(`Extra context: ${target.context.slice(0, 300)}`);

    try {
      const answer = await aiClient.generateChatMessages(
        [
          { role: 'system', content: system },
          { role: 'user', content: lines.join('\n') }
        ],
        { temperature: 0.95, maxOutputTokens: 300 }
      );

      if (!answer) return send(ctx, ROAST_UNAVAILABLE, true);

      const escapedName = target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const namePrefix = ['you', 'me', 'him', 'her', 'them', 'this person'].includes(target.name.toLowerCase())
        ? null
        : new RegExp(`^${escapedName}\\s*[:,]\\s*`, 'i');
      let text = aiClient.normalizeDashPunctuation(answer.trim())
        .replace(/^(?:Roast|Reply|Response|Answer)\s*:\s*/i, '')
        .trim();
      if (namePrefix) text = text.replace(namePrefix, '').trim();

      if (!text) return send(ctx, ROAST_UNAVAILABLE, true);
      return send(ctx, text, true);
    } catch (err) {
      console.error('Roast command error:', (err as Error).message);
      return send(ctx, ROAST_UNAVAILABLE, true);
    }
  }
};

const proverbCommand = localCommand('proverb', 'Get a random proverb', 'proverbs', 24, formatProverb);
const truthCommand = localCommand('truth', 'Ask a truth question', 'truths', 27);

module.exports = [
  adviceCommand,
  quoteCommand,
  proverbCommand,
  roastCommand,
  truthCommand
];
