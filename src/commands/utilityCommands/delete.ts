const permissions = require('../../core/permissions');
const state = require('../../utils/stateHelpers');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');

// delete - reply to a bot message to delete it. Owner or sudo only.
async function handle(sock, msg, sender, userJid) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const repliedToId = ctx?.stanzaId;

  if (!repliedToId) {
    return sock.sendMessage(sender, {
      text: replies.missingInput('del (reply a bot message)', config.prefix, {
        command: 'del',
        description: 'Delete a message sent by the bot.'
      })
    }, { quoted: msg });
  }

  if (!state.isBotMessageId(repliedToId)) {
    return sock.sendMessage(sender, {
      text: '✗ You can only delete messages sent by the bot!'
    }, { quoted: msg });
  }

  if (!permissions.isOwner(userJid) && !permissions.isSudo(userJid)) {
    return sock.sendMessage(sender, {
      text: '✗ Only the owner or sudo users can delete bot messages!'
    }, { quoted: msg });
  }

  try {
    await sock.sendMessage(sender, {
      delete: { remoteJid: sender, fromMe: true, id: repliedToId }
    });
  } catch (err) {
    console.error('Delete command error:', (err as Error).message);
    await sock.sendMessage(sender, {
      text: '✗ Failed to delete message.'
    }, { quoted: msg });
  }
}

module.exports = { handle };
export {};
