const groupHelpers = require('./groupHelpers');

function botIdentities(ctx) {
  const values = [
    ctx.bot?.botUserId,
    ctx.bot?.botLid,
    ctx.sock?.user?.id,
    ctx.sock?.authState?.creds?.me?.id,
    ctx.sock?.authState?.creds?.me?.lid
  ];

  return new Set(
    values
      .map((value) => String(groupHelpers.normalizeJid(value) || ''))
      .filter(Boolean)
  );
}

function quotedTarget(ctx) {
  const info = groupHelpers.contextInfo(ctx.msg);
  if (!info?.stanzaId || !info?.quotedMessage) return ctx.msg;

  const participant = info.participant || '';
  const fromMe = Boolean(
    participant && botIdentities(ctx).has(groupHelpers.normalizeJid(participant))
  );

  return {
    key: {
      remoteJid: info.remoteJid || ctx.msg?.key?.remoteJid || ctx.sender,
      fromMe,
      id: info.stanzaId,
      ...(participant ? { participant } : {})
    },
    message: info.quotedMessage,
    ...(participant ? { participant } : {})
  };
}

module.exports = { quotedTarget };
