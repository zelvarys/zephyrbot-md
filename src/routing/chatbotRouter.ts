const botState = require('../models/botStateModel');
const chatbotConversation = require('../services/ai/chatbotConversation');
const chatHistory = require('../utils/chatHistory');
const jid = require('../utils/jidHelpers');
const { hasImageMessage, downloadChatbotImage } = require('../services/media/downloadHelpers');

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

    if (hasImage && !image) {
      await sock.sendMessage(
        sender,
        { text: chatbotConversation.FAILURE_MESSAGES.imageDownload },
        { quoted: msg }
      );
      if (stats) stats.commandsExecuted++;
      return;
    }

    const reply = await chatbotConversation.generateResponse(cleanText, userJid, sender, image);
    if (reply) {
      const sent = await sock.sendMessage(sender, { text: reply }, { quoted: msg });
      if (sent) chatHistory.appendBotMessage(sender, reply);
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
  const cleanedText = isTagged ? stripped : String(text || '').trim();

  if (!hasImage && !cleanedText && !isTagged) return;

  await respond(sock, msg, cleanedText, sender, userJid, stats, hasImage);
}

module.exports = { routeChatbot };
export {};
