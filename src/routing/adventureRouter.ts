const config = require('../config');
const registry = require('../core/commandRegistry');
const replyState = require('../utils/adventureReplyState');
const replies = require('../utils/replyHelpers');
const groupHelpers = require('../utils/groupHelpers');
const { getQuotedStanzaId } = require('../utils/messageHelpers');

async function routeAdventureReply(sock, msg, text, sender, userJid) {
  const value = String(text || '').trim();
  if (!/^\d+$/.test(value)) return false;

  const messageId = getQuotedStanzaId(msg);
  if (!messageId) return false;

  const entry = replyState.get(messageId);
  if (!entry || entry.chatJid !== sender) return false;

  const number = parseInt(value, 10);
  const itemId = entry.itemIds[number - 1];

  if (!itemId) {
    const sent = await replies.rawReply(
      sock,
      msg,
      sender,
      `✗ Invalid item number. Choose 1-${entry.itemIds.length}.`
    );

    if (sent?.key?.id) {
      if (entry.type === 'inventory') {
        replyState.registerInventoryMessage(
          sent.key.id,
          entry.chatJid,
          entry.userJid,
          entry.itemIds
        );
      } else {
        replyState.registerShopMessage(sent.key.id, entry.chatJid, entry.itemIds);
      }
    }

    return true;
  }

  let commandName = 'buy';

  if (entry.type === 'inventory') {
    if (groupHelpers.normalizeJid(entry.userJid) !== groupHelpers.normalizeJid(userJid)) {
      await replies.rawReply(sock, msg, sender, '✗ You can only sell from your own inventory.');
      return true;
    }
    commandName = 'sell';
  }

  registry.loadAll();
  const command = registry.get(commandName);
  if (!command) return false;

  await command.handler({
    sock,
    bot: global.botInstance,
    msg,
    sender,
    userJid,
    args: [itemId],
    fullText: itemId,
    isGroup: String(sender || '').endsWith('@g.us'),
    command: commandName,
    config
  });

  return true;
}

module.exports = { routeAdventureReply };
export {};
