import type { CommandContext, CommandDefinition } from '../../types/command';

const crypto = require('crypto');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');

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

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

async function groupParticipants(ctx: CommandContext) {
  const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
  return Array.isArray(metadata?.participants) ? metadata.participants : [];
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

const shipCommand: CommandDefinition = {
  name: 'ship',
  category: 'Fun',
  description: 'Pair two group members',
  usage: 'ship [@mention] [@mention]',
  groupOnly: true,
  order: 31,
  handler: async (ctx) => {
    try {
      const participants = await groupParticipants(ctx);
      const participantJids = participants
        .map((participant: any) => groupHelpers.participantJid(participant))
        .filter(Boolean);

      const mentioned = groupHelpers.mentionedJids(ctx.msg);
      let first = '';
      let second = '';

      if (mentioned.length >= 2) {
        first = mentioned[0];
        second = mentioned[1];
      } else if (mentioned.length === 1) {
        first = ctx.userJid;
        second = mentioned[0];
      } else {
        if (participantJids.length < 2) return failed(ctx, 'I need at least two members to ship.');

        const pool = [...participantJids].sort(() => Math.random() - 0.5);
        first = pool[0];
        second = pool[1];
      }

      if (groupHelpers.normalizeJid(first) === groupHelpers.normalizeJid(second)) {
        return failed(ctx, 'Please choose two different people.');
      }

      const sorted = [groupHelpers.normalizeJid(first), groupHelpers.normalizeJid(second)].sort();
      const hash = crypto.createHash('sha256').update(sorted.join(':')).digest();
      const percent = 50 + (hash.readUInt16BE(0) % 51);

      const firstLabel = `@${groupHelpers.jidToNumber(first)}`;
      const secondLabel = `@${groupHelpers.jidToNumber(second)}`;

      return ctx.sock.sendMessage(
        ctx.sender,
        {
          text: `💞 *SHIP*\n${firstLabel} + ${secondLabel}\n\nCompatibility: *${percent}%*`,
          mentions: [first, second]
        },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return failed(ctx, 'I could not ship anyone right now.');
    }
  }
};

module.exports = [hugCommand, slapCommand, shipCommand];
