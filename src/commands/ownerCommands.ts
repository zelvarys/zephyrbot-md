const config = require('../config');
const botState = require('../models/botStateModel');
const userModel = require('../models/userModel');
const gameStatsModel = require('../models/gameStatsModel');
const jid = require('../utils/jidHelpers');
const formatter = require('../utils/commandFormat');

// -------------------- broadcast --------------------

async function broadcast(sock, msg, sender, userJid, args, fullText) {
  if (!args.length) {
    return sock.sendMessage(sender, {
      text: formatter.panel('broadcast', {
        description: 'Send a message to every group the bot is in.',
        usage: `${config.prefix}broadcast <message>`
      })
    }, { quoted: msg });
  }

  const ownerJid = jid.phoneToUserJid(config.ownerNumber);
  const result = await broadcastToAllGroups(sock, fullText);

  await sock.sendMessage(ownerJid, {
    text: `✅ *Broadcast complete!*\nSuccessfully sent to ${result.success} groups`
  });
}

async function broadcastToAllGroups(sock, message) {
  const groups = Object.keys(global.groupData || {});

  if (groups.length === 0) {
    return { success: 0, failed: 0, total: 0 };
  }

  let success = 0;
  let failed = 0;

  for (const groupId of groups) {
    try {
      await sock.sendMessage(groupId, {
        text: formatter.panel('broadcast', {
          label: 'MESSAGE',
          body: message
        })
      });
      success++;
      // Small delay between sends to avoid tripping rate limits.
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch (err) {
      console.error(`Broadcast failed for ${groupId}:`, (err as Error).message);
      failed++;
    }
  }

  return { success, failed, total: groups.length };
}

// -------------------- groups --------------------

async function groups(sock, msg, sender) {
  const groupMap = global.groupData || {};
  const groupKeys = Object.keys(groupMap);

  if (groupKeys.length === 0) {
    return sock.sendMessage(sender, {
      text: '❌ The bot is not in any groups.'
    }, { quoted: msg });
  }

  const entries: string[] = [];
  let totalMembers = 0;

  for (let i = 0; i < groupKeys.length; i++) {
    const group = groupMap[groupKeys[i]];
    const memberCount = group.participants ? group.participants.length : 0;
    totalMembers += memberCount;

    entries.push(
      `*${i + 1}. ${group.name || 'Unknown Group'}*\n` +
      `*Members:* ${memberCount}\n` +
      `*Active:* ${formatRelative(new Date(group.lastActivity))}`
    );
  }

  await sock.sendMessage(sender, {
    text: formatter.panel('groups', {
      label: 'LIST',
      fields: {
        'Total Groups': groupKeys.length,
        'Total Members': totalMembers
      },
      body: entries.join('\n\n')
    })
  }, { quoted: msg });
}

function formatRelative(date) {
  const diffMin = Math.floor((Date.now() - date.getTime()) / (1000 * 60));

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} mins ago`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)} hours ago`;
  return `${Math.floor(diffMin / 1440)} days ago`;
}

// -------------------- mode --------------------

async function mode(sock, msg, sender, userJid, args) {
  if (!args.length) {
    return sock.sendMessage(sender, {
      text: formatter.panel('mode', {
        fields: { Current: botState.getMode().toUpperCase() },
        description: 'Control who can use the bot.',
        usage: `${config.prefix}mode <public/private>`
      })
    }, { quoted: msg });
  }

  const newMode = args[0].toLowerCase();

  if (newMode !== 'public' && newMode !== 'private') {
    return sock.sendMessage(sender, {
      text: '❌ Invalid mode! Use "public" or "private"'
    }, { quoted: msg });
  }

  if (newMode === botState.getMode()) {
    return sock.sendMessage(sender, {
      text: `❌ Bot is already in ${botState.getMode().toUpperCase()} mode!`
    }, { quoted: msg });
  }

  botState.setMode(newMode);

  await sock.sendMessage(sender, {
    text: `✅ Bot mode changed to ${newMode.toUpperCase()}!`
  }, { quoted: msg });
}

// -------------------- restart --------------------

async function restart(sock, msg, sender) {
  await sock.sendMessage(sender, {
    text: '🔄 Saving data and restarting...'
  }, { quoted: msg });

  try {
    userModel.saveAll();
    gameStatsModel.saveAll();
    botState.save();
  } catch (err) {
    console.error('Save on restart failed:', (err as Error).message);
  }

  setTimeout(() => process.exit(0), 500);
}

module.exports = {
  broadcast,
  groups,
  mode,
  restart
};
export {};
