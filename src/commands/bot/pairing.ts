import type { CommandContext, CommandDefinition } from '../../types/command';

const replies = require('../../utils/replyHelpers');
const pairingSessions = require('../../services/pairingSessions');

const PAIR_USAGE = 'pair <number>';

const pairCommand: CommandDefinition = {
  name: 'pair',
  category: 'Owner',
  description: 'Generate a WhatsApp pairing code',
  usage: PAIR_USAGE,
  ownerOnly: true,
  order: 12,
  handler: async (ctx: CommandContext) => {
    const number = String(ctx.args[0] || '').trim();

    if (!number) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput(PAIR_USAGE, ctx.config.prefix)
      );
    }

    try {
      const result = await pairingSessions.createPairingCode(number);

      return replies.plainReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*WhatsApp pairing code*\n\`${result.formatted}\`\n\n` +
          `1. Open WhatsApp on +${pairingSessions.normalizeNumber(number)}\n` +
          '2. Go to Settings → Linked Devices → Link a Device\n' +
          '3. Tap "Link with phone number instead"\n' +
          '4. Enter the code above\n\n' +
          'The code expires in 55 seconds.'
      );
    } catch (err) {
      console.error('Pairing code generation failed:', (err as Error).message);

      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput(
          'I could not generate a pairing code. Check the number and try again.'
        )
      );
    }
  }
};

module.exports = [pairCommand];
export {};
