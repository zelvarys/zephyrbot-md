import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const providerClient = require('../../services/ai/providerClient');
const replies = require('../../utils/replyHelpers');
const { getQuotedText } = require('../../utils/messageHelpers');

function createProviderCommand(
  name: string,
  description: string,
  order: number
): CommandDefinition {
  return {
    name,
    category: 'AI',
    description,
    usage: `${name} <question>`,
    order,
    handler: async ({ sock, msg, sender, userJid, fullText }: CommandContext) => {
      const input = (fullText || getQuotedText(msg) || '').trim();

      if (!input) {
        return replies.reply(
          sock,
          msg,
          sender,
          replies.missingInput(`${name} <question>`, config.prefix)
        );
      }

      if (input.length > 1000) {
        return replies.reply(
          sock,
          msg,
          sender,
          replies.invalidInput('Please keep it under 1000 characters.')
        );
      }

      try {
        const answer = await providerClient.generate(name, input);

        if (!answer) {
          return replies.reply(sock, msg, sender, replies.unavailable());
        }

        await replies.plainReply(sock, msg, sender, answer.trim());
      } catch (err) {
        console.error(`${name} command error:`, (err as Error).message);
        await replies.reply(sock, msg, sender, replies.unavailable());
      }
    }
  };
}

const commands: CommandDefinition[] = [
  createProviderCommand('codex', 'Ask the Codex coding assistant', 4),
  createProviderCommand('deepseek', 'Ask the DeepSeek reasoning assistant', 5),
  createProviderCommand('claude', 'Ask the Claude writing assistant', 6)
];

module.exports = commands;
