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

// -------------------- mode --------------------

async function mode(sock, msg, sender, userJid, args) {
  if (!args.length) {
    return sock.sendMessage(sender, {
      text: formatter.panel('mode', {
        fields: { Status: botState.getMode().toUpperCase() },
        description: 'Control who can use the bot.',
        usage: [`${config.prefix}mode public`, `${config.prefix}mode private`]
      })
    }, { quoted: msg });
  }

  const newMode = args[0].toLowerCase();

  if (newMode !== 'public' && newMode !== 'private') {
    return sock.sendMessage(sender, {
      text: formatter.panel('mode', {
        label: 'STATUS',
        fields: { Status: botState.getMode().toUpperCase() },
        description: 'Control who can use the bot.',
        usage: [`${config.prefix}mode public`, `${config.prefix}mode private`]
      })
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
  mode,
  restart
};
export {};
