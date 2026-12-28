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
    const identities = [
      participant.id,
      participant.jid,
      participant.lid,
      participant.phoneNumber,
      participant.phone
    ]
      .map(normalizeJid)
      .filter(Boolean);

    return identities.includes(id);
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

async function isGroupCreator(sock, groupJid, userJid) {
  if (!sock || typeof sock.groupMetadata !== 'function') return false;

  try {
    const metadata = await sock.groupMetadata(groupJid);
    const participants = metadata?.participants || [];

    if (!global.groupData) global.groupData = {};
    global.groupData[groupJid] = {
      ...(global.groupData[groupJid] || {}),
      name: metadata?.subject,
      participants,
      lastActivity: new Date(),
      lastFetched: Date.now()
    };

    const participant = findParticipant(participants, userJid);
    return participant?.admin === 'superadmin';
  } catch (err) {
    return false;
  }
}

async function isBotGroupAdmin(sock, groupJid, bot) {
  const candidates = [
    bot?.botUserId,
    bot?.botLid,
    sock?.user?.id,
    sock?.user?.lid,
    sock?.authState?.creds?.me?.id,
    sock?.authState?.creds?.me?.lid
  ]
    .map(normalizeJid)
    .filter(Boolean);

  if (candidates.length === 0) return false;
  if (!sock || typeof sock.groupMetadata !== 'function') return false;

  try {
    const metadata = await sock.groupMetadata(groupJid);
    const participants = metadata?.participants || [];

    global.groupData[groupJid] = {
      ...(global.groupData[groupJid] || {}),
      name: metadata?.subject,
      participants,
      lastActivity: new Date(),
      lastFetched: Date.now()
    };

    const uniqueCandidates = [...new Set(candidates)];
    return participants.some(
      (participant) =>
        isAdminParticipant(participant) &&
        uniqueCandidates.some((candidate) => findParticipant([participant], candidate))
    );
  } catch (err) {
    return false;
  }
}

async function authorize(command, ctx) {
  const { sock, sender, userJid, isGroup, bot } = ctx;

  if (command.groupOnly && !isGroup) {
    return { ok: false, message: '✗ That command only works in a group.' };
  }

  if (command.ownerOnly) {
    const allowed = isOwner(userJid) || (command.sudoAllowed === true && isSudo(userJid));

    if (!allowed) {
      return { ok: false, message: '✗ That command is only available to the bot owner.' };
    }
  } else if (command.adminOnly) {
    if (isOwner(userJid) || isSudo(userJid)) {
      // Owner and sudo users bypass the user-admin check.
    } else if (!isGroup) {
      return { ok: false, message: '✗ That command is only available to group admins.' };
    } else {
      const admin = await isGroupAdmin(sock, sender, userJid);
      if (!admin) {
        return { ok: false, message: '✗ That command is only available to group admins.' };
      }
    }
  }

  if (command.groupCreatorOnly) {
    if (!isGroup) {
      return { ok: false, message: '✗ That command only works in a group.' };
    }

    const creator = await isGroupCreator(sock, sender, userJid);
    if (!creator) {
      return { ok: false, message: "✗ Only this group's creator can use that command." };
    }
  }

  if (command.botAdmin) {
    if (!isGroup) {
      return { ok: false, message: '✗ That command only works in a group.' };
    }

    const admin = await isBotGroupAdmin(sock, sender, bot);
    if (!admin) {
      return {
        ok: false,
        message: '✗ I need to be a group admin before I can use that command.'
      };
    }
  }

  return { ok: true };
}

module.exports = {
  normalizeJid,
  findParticipant,
  isOwner,
  isSudo,
  isGroupAdmin,
  isGroupCreator,
  authorize
};

export {};
