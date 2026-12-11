import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');

function getContextInfo(msg: any): any {
  return msg?.message?.extendedTextMessage?.contextInfo || null;
}

function resolveTarget(ctx: CommandContext): { jid: string | null; label: string } {
  const contextInfo = getContextInfo(ctx.msg);
  const mentioned = contextInfo?.mentionedJid?.[0] || null;
  const replied = contextInfo?.participant || null;
  const jid = mentioned || replied;

  if (jid) {
    return { jid, label: `@${jid.split('@')[0].split(':')[0]}` };
  }

  const text = (ctx.args || []).join(' ').trim();
  return { jid: null, label: text };
}

async function sendAction(
  ctx: CommandContext,
  text: string,
  mentions: string[] = []
): Promise<unknown> {
  return ctx.sock.sendMessage(ctx.sender, { text, mentions }, { quoted: ctx.msg });
}

function actorName(ctx: CommandContext): string {
  return ctx.msg?.pushName || 'Someone';
}

const hugCommand: CommandDefinition = {
  name: 'hug',
  category: 'Fun',
  description: 'Hug someone',
  usage: 'hug [@mention]',
  order: 29,
  handler: async (ctx) => {
    const actor = actorName(ctx);
    const target = resolveTarget(ctx);

    if (target.label) {
      return sendAction(
        ctx,
        `*Hug*\n${actor} hugs ${target.label}.`,
        target.jid ? [target.jid] : []
      );
    }

    return sendAction(ctx, `*Hug*\nA warm hug for ${actor}.`);
  }
};

const slapCommand: CommandDefinition = {
  name: 'slap',
  category: 'Fun',
  description: 'Slap someone with a trout',
  usage: 'slap [@mention]',
  order: 30,
  handler: async (ctx) => {
    const actor = actorName(ctx);
    const target = resolveTarget(ctx);

    if (target.label) {
      return sendAction(
        ctx,
        `*Slap*\n${actor} slaps ${target.label} with a large trout.`,
        target.jid ? [target.jid] : []
      );
    }

    return sendAction(ctx, `*Slap*\nA large trout appears, but ${actor} ducks.`);
  }
};

function compatibility(first: string, second: string): number {
  const names = [first.trim().toLowerCase(), second.trim().toLowerCase()].sort();
  const digest = crypto.createHash('sha256').update(names.join('|')).digest('hex');
  return parseInt(digest.slice(0, 8), 16) % 101;
}

function meter(percent: number): string {
  const filled = Math.round(percent / 10);
  return `[${'#'.repeat(filled)}${'-'.repeat(10 - filled)}] ${percent}%`;
}

const shipCommand: CommandDefinition = {
  name: 'ship',
  category: 'Fun',
  description: 'Calculate a compatibility score',
  usage: 'ship <name> or ship <name1> | <name2>',
  order: 31,
  handler: async (ctx) => {
    const { sock, msg, sender, args, fullText } = ctx;
    const input = (fullText || args.join(' ') || '').trim();

    if (!input) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput(
          ['ship <name>', 'ship <name1> | <name2>'],
          config.prefix
        )
      );
    }

    let first: string;
    let second: string;

    if (input.includes('|')) {
      const parts = input.split('|').map((part) => part.trim()).filter(Boolean);
      if (parts.length < 2) {
        return replies.reply(
          sock,
          msg,
          sender,
          replies.invalidInput('Use a pipe between both names, like ship Alice | Bob.')
        );
      }
      first = parts[0];
      second = parts[1];
    } else {
      first = ctx.msg?.pushName || 'You';
      second = input;
    }

    if (first.toLowerCase() === second.toLowerCase()) {
      return replies.reply(sock, msg, sender, '*Ship*\nThat is the same name. Pick two different names.');
    }

    const percent = compatibility(first, second);
    return replies.reply(
      sock,
      msg,
      sender,
      `*Ship*\n${first} + ${second}\n${meter(percent)}`
    );
  }
};

module.exports = [hugCommand, slapCommand, shipCommand];
