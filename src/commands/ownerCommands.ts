const config = require('../config');
const botState = require('../models/botStateModel');
const userModel = require('../models/userModel');
const gameStatsModel = require('../models/gameStatsModel');
const formatter = require('../utils/commandFormat');
const replies = require('../utils/replyHelpers');
const confirmations = require('../utils/confirmations');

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

  const groupCount = Object.keys(global.groupData || {}).length;

  if (groupCount === 0) {
    return replies.reply(
      sock,
      msg,
      sender,
      replies.invalidInput('There are no groups to broadcast to.')
    );
  }

  const token = confirmations.create(sender, userJid, {
    onConfirm: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      try {
        await replies.plainReply(activeSock, activeMsg, activeSender, 'Broadcasting...');
        const result = await broadcastToAllGroups(activeSock, fullText);
        const failed = result.failed > 0 ? `\nFailed: ${result.failed}` : '';
        await replies.plainReply(
          activeSock,
          activeMsg,
          activeSender,
          `✓ Broadcast complete!\nSent to ${result.success} of ${result.total} groups.${failed}`
        );
      } catch (err) {
        await replies.plainReply(
          activeSock,
          activeMsg,
          activeSender,
          replies.unavailable()
        );
      }
    },
    onCancel: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      await replies.plainReply(activeSock, activeMsg, activeSender, 'Broadcast cancelled.');
    }
  });

  return confirmations.prompt(sock, msg, sender, {
    body: fullText,
    footer: `This message will be sent to ${groupCount} group(s).`,
    confirmText: 'Broadcast',
    cancelText: 'Cancel',
    token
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
    return replies.plainReply(
      sock,
      msg,
      sender,
      `Bot is already in ${botState.getMode().toUpperCase()} mode.`
    );
  }

  botState.setMode(newMode);

  await replies.plainReply(sock, msg, sender, `Bot mode changed to ${newMode.toUpperCase()}.`);
}

// -------------------- restart --------------------

async function restart(sock, msg, sender) {
  await replies.plainReply(sock, msg, sender, 'Saving data and restarting...');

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
