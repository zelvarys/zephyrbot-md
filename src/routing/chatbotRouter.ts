const botState = require('../models/botStateModel');
const chatbotConversation = require('../services/ai/chatbotConversation');
const jid = require('../utils/jidHelpers');
const { hasImageMessage, downloadChatbotImage } = require('../services/media/downloadHelpers');

// Reply sent when a group member tags the bot without any other content.
// A short acknowledgement beats a full AI round-trip for a bare mention.
const FIXED_TAG_REPLY = 'Hey, how can I help you?';

async function sendTyping(sock, jid, state) {
  if (typeof sock.sendPresenceUpdate !== 'function') return;

  try {
    await sock.sendPresenceUpdate(state, jid);
  } catch {}
}

async function respond(sock, msg, text, sender, userJid, stats, hasImage) {
  await sendTyping(sock, sender, 'composing');

  try {
    const image = hasImage ? await downloadChatbotImage(sock, msg) : null;
    const cleanText = typeof text === 'string' ? text.trim() : '';

    if (!image && !cleanText) return;

    const reply = await chatbotConversation.generateResponse(cleanText, userJid, sender, image);
    if (reply) {
      await sock.sendMessage(sender, { text: reply }, { quoted: msg });
      if (stats) stats.commandsExecuted++;
    }
  } finally {
    await sendTyping(sock, sender, 'paused');
  }
}

async function routeChatbot(sock, msg, text, sender, userJid, isGroup, isReplyToBot, isTagged, stats) {
  const hasImage = hasImageMessage(msg);

  // Private chats: respond to every non-empty message or image when DM replies
  // are enabled.
  if (!isGroup) {
    if (!botState.isChatbotDmEnabled()) return;
    if (!hasImage && (!text || !text.trim())) return;

    await respond(sock, msg, text, sender, userJid, stats, hasImage);
    return;
  }

  if (!botState.isChatbotEnabled()) return;

  // Group chats: engage only when tagged or replying to the bot.
  if (!isTagged && !isReplyToBot) return;

  const stripped = jid.stripMentions(text);

  if (isTagged && !isReplyToBot && !stripped && !hasImage) {
    await sock.sendMessage(sender, { text: FIXED_TAG_REPLY }, { quoted: msg });
    if (stats) stats.commandsExecuted++;
    return;
  }

  await respond(sock, msg, hasImage ? stripped : text, sender, userJid, stats, hasImage);
}

module.exports = { routeChatbot };
export {};
