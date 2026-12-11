const ownerChecker = require('../utils/ownerChecker');

// Access control for commands. Owner and sudo users bypass admin checks.
// Group admin state is read from the cached group metadata and refreshed on
// demand when the cache does not know the participant.

function normalizeJid(jid) {
  if (!jid || typeof jid !== 'string') return '';
  return jid.split('@')[0].split(':')[0];
}

function isOwner(userJid) {
  return ownerChecker.isOwner(userJid);
}

function isSudo(userJid) {
  const id = normalizeJid(userJid);
  if (!id) return false;

  const sudoUsers = Array.isArray(global.sudoUsers) ? global.sudoUsers : [];
  return sudoUsers.some((entry) => normalizeJid(entry) === id);
}

function findParticipant(participants, userJid) {
  const id = normalizeJid(userJid);

  return participants.find((participant) => {
    const participantId = normalizeJid(participant.id || participant.jid || '');
    return participantId === id;
  });
}

function isAdminParticipant(participant) {
  if (!participant) return false;
  return (
    participant.admin === 'admin' ||
    participant.admin === 'superadmin' ||
    participant.isAdmin === true
  );
}

function isGroupAdminFromCache(groupJid, userJid) {
  const group = global.groupData && global.groupData[groupJid];
  if (!group || !Array.isArray(group.participants)) return null;

  const participant = findParticipant(group.participants, userJid);
  if (!participant) return null;

  return isAdminParticipant(participant);
}

async function isGroupAdmin(sock, groupJid, userJid) {
  const cached = isGroupAdminFromCache(groupJid, userJid);
  if (cached !== null) return cached;

  if (!sock || typeof sock.groupMetadata !== 'function') return false;

  try {
    const metadata = await sock.groupMetadata(groupJid);

    global.groupData[groupJid] = {
      ...(global.groupData[groupJid] || {}),
      name: metadata.subject,
      participants: metadata.participants || [],
      lastActivity: new Date(),
      lastFetched: Date.now()
    };

    return isGroupAdminFromCache(groupJid, userJid) === true;
  } catch (err) {
    return false;
  }
}

async function authorize(command, ctx) {
  const { sock, sender, userJid, isGroup } = ctx;

  if (command.groupOnly && !isGroup) {
    return { ok: false, message: '✗ That command only works in a group.' };
  }

  if (command.ownerOnly) {
    if (!isOwner(userJid) && !isSudo(userJid)) {
      return { ok: false, message: '✗ That command is only available to the bot owner.' };
    }
    return { ok: true };
  }

  if (command.adminOnly) {
    if (isOwner(userJid) || isSudo(userJid)) return { ok: true };

    if (!isGroup) {
      return { ok: false, message: '✗ That command is only available to group admins.' };
    }

    const admin = await isGroupAdmin(sock, sender, userJid);
    if (!admin) {
      return { ok: false, message: '✗ That command is only available to group admins.' };
    }
  }

  return { ok: true };
}

module.exports = {
  normalizeJid,
  isOwner,
  isSudo,
  isGroupAdmin,
  authorize
};

export {};
