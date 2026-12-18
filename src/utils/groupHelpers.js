// Shared helpers for group metadata, participant labels, and target
// resolution. Kept separate from command code so permission checks and
// group commands agree on JID handling.

function normalizeJid(jid) {
  if (!jid || typeof jid !== 'string') return '';
  return jid.split('@')[0].split(':')[0];
}

function isUsableContactName(value) {
  if (typeof value !== 'string') return false;
  const name = value.trim();
  if (!name) return false;
  if (/^[+\d\s().-]+$/.test(name)) return false;
  if (/@(?:s\.whatsapp\.net|lid|g\.us|c\.us)$/i.test(name)) return false;
  return true;
}

function phoneToJid(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return null;
  return `${digits}@s.whatsapp.net`;
}

function jidToNumber(jid) {
  return normalizeJid(jid);
}

function participantJid(participant) {
  if (!participant) return '';
  return participant.id || participant.jid || '';
}

function participantPnJid(participant) {
  if (!participant) return '';

  const candidates = [
    participant.phoneNumber,
    participant.phone,
    participantJid(participant)
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const value = String(candidate);
    if (/@lid$/i.test(value)) continue;
    if (/@(?:s\.whatsapp\.net|c\.us)$/i.test(value)) return value;
    if (/^\+?\d+$/.test(value)) return `${value.replace(/\D/g, '')}@s.whatsapp.net`;
  }

  return '';
}

function participantLidJid(participant) {
  if (!participant) return '';

  const candidates = [participant.lid, participantJid(participant)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const value = String(candidate);
    if (/@lid$/i.test(value)) return value;
  }

  return '';
}

function participantPhone(participant) {
  const pn = participantPnJid(participant);
  if (pn) return jidToNumber(pn);
  return jidToNumber(participantJid(participant));
}

function contactNameFor(participant) {
  if (!participant) return '';
  const names = global.contactNames || {};
  const ids = [
    participantJid(participant),
    participant.phoneNumber,
    participant.lid
  ].filter(Boolean);

  for (const jid of ids) {
    const cached = names[normalizeJid(jid)];
    if (isUsableContactName(cached)) return cached.trim();
  }

  const candidates = [
    participant.name,
    participant.display_name,
    participant.notify,
    participant.verifiedName,
    participant.username
  ];

  for (const candidate of candidates) {
    if (isUsableContactName(candidate)) return candidate.trim();
  }

  return '';
}

function participantName(participant) {
  if (!participant) return 'Unknown';
  return contactNameFor(participant) || participantPhone(participant) || 'Unknown';
}

function findParticipant(metadata, jid) {
  if (!metadata || !Array.isArray(metadata.participants)) return null;
  const target = normalizeJid(jid);
  return metadata.participants.find((entry) => normalizeJid(participantJid(entry)) === target) || null;
}

function isAdmin(participant) {
  return !!participant && (participant.admin === 'admin' || participant.admin === 'superadmin');
}

function participantLabel(participant) {
  const name = contactNameFor(participant);
  const number = participantPhone(participant);
  return name && name !== number ? `${name} (+${number})` : `+${number}`;
}

async function getMetadata(sock, groupJid) {
  const metadata = await sock.groupMetadata(groupJid);
  if (metadata) {
    global.groupData[groupJid] = {
      ...(global.groupData[groupJid] || {}),
      name: metadata.subject,
      participants: metadata.participants || [],
      lastActivity: new Date(),
      lastFetched: Date.now()
    };
  }
  return metadata;
}

function contextInfo(msg) {
  return msg?.message?.extendedTextMessage?.contextInfo || null;
}

function mentionedJids(msg) {
  const info = contextInfo(msg);
  return Array.isArray(info?.mentionedJid) ? info.mentionedJid : [];
}

function repliedParticipant(msg) {
  const info = contextInfo(msg);
  return info?.participant || null;
}

function resolveTargetJid(msg, text) {
  const mentioned = mentionedJids(msg);
  if (mentioned.length > 0) return mentioned[0];

  const replied = repliedParticipant(msg);
  if (replied) return replied;

  return phoneToJid(text);
}

function chunk(list, size) {
  const result = [];
  for (let i = 0; i < list.length; i += size) result.push(list.slice(i, i + size));
  return result;
}

function onOff(value) {
  const lower = String(value || '').toLowerCase();
  if (['on', 'enable', 'enabled', 'yes', 'true', '1'].includes(lower)) return true;
  if (['off', 'disable', 'disabled', 'no', 'false', '0'].includes(lower)) return false;
  return null;
}

module.exports = {
  normalizeJid,
  isUsableContactName,
  phoneToJid,
  jidToNumber,
  participantJid,
  participantPnJid,
  participantLidJid,
  participantPhone,
  contactNameFor,
  participantName,
  findParticipant,
  isAdmin,
  participantLabel,
  getMetadata,
  contextInfo,
  mentionedJids,
  repliedParticipant,
  resolveTargetJid,
  chunk,
  onOff
};
