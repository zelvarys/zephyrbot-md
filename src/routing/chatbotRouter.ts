const botState = require('../models/botStateModel');
const chatbotConversation = require('../services/ai/chatbotConversation');
const jid = require('../utils/jidHelpers');
const { hasImageMessage, downloadChatbotImage } = require('../services/media/downloadHelpers');
const { getMessageContextInfo, getQuotedText } = require('../utils/messageHelpers');

async function sendTyping(sock, jid, state) {
  if (typeof sock.sendPresenceUpdate !== 'function') return;

  try {
    await sock.sendPresenceUpdate(state, jid);
  } catch {}
}

function buildReplyContext(msg, isReplyToBot) {
  const quotedText = String(getQuotedText(msg) || '').trim();
  if (!quotedText) return null;

  const contextInfo = getMessageContextInfo(msg);
  return {
    text: quotedText,
    sender: contextInfo?.participant || null,
    fromBot: Boolean(isReplyToBot)
  };
}

async function respond(sock, msg, text, sender, userJid, stats, hasImage, replyContext = null) {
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

    const reply = await chatbotConversation.generateResponse(cleanText, userJid, sender, image, replyContext);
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
  const replyContext = buildReplyContext(msg, isReplyToBot);

  // Private chats: respond to every non-empty message or image when DM replies
  // are enabled.
  if (!isGroup) {
    if (!botState.isChatbotDmEnabled()) return;
    if (!hasImage && (!text || !text.trim())) return;

    await respond(sock, msg, text, sender, userJid, stats, hasImage, replyContext);
    return;
  }

  if (!botState.isChatbotEnabled()) return;

  // Group chats: engage only when tagged or replying to the bot.
  if (!isTagged && !isReplyToBot) return;

  const stripped = jid.stripMentions(text);
  const cleanedText = isTagged ? stripped : String(text || '').trim();

  if (!hasImage && !cleanedText && !isTagged) return;

  await respond(sock, msg, cleanedText, sender, userJid, stats, hasImage, replyContext);
}

module.exports = { routeChatbot };
export {};
