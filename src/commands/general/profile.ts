import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getContextInfo } = require('../../utils/targetHelpers');
const { downloadQuotedMedia } = require('../../services/media/downloadHelpers');
const {
  unwrapMessage,
  extractText,
  getRawQuotedMessage,
  isViewOnceMessage
} = require('../../utils/messageHelpers');

async function fetchProfilePicture(sock: any, jid: string): Promise<string | null> {
  for (const type of ['image', 'preview']) {
    try {
      const url = await sock.profilePictureUrl(jid, type);
      if (url) return url;
    } catch (err) {
      // Try the next size before giving up.
    }
  }
  return null;
}

const getppCommand: CommandDefinition = {
  name: 'getpp',
  category: 'General',
  description: "Get a user's profile picture",
  usage: 'getpp (reply to a member)',
  order: 33,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const target = getContextInfo(msg)?.participant;

    if (!target) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('getpp (reply to a member)', config.prefix)
      );
    }

    const url = await fetchProfilePicture(sock, target);

    if (!url) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput('That user does not have a profile picture available.')
      );
    }

    try {
      return await sock.sendMessage(sender, { image: { url } }, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, url);
    }
  }
};

async function getViewOncePayload(sock: any, msg: any) {
  const raw = getRawQuotedMessage(msg);

  if (!raw) return { missing: true };
  if (!isViewOnceMessage(raw)) {
    return { error: 'The replied message is not a view-once message.' };
  }

  const inner = unwrapMessage(raw);
  let media = null;

  try {
    media = await downloadQuotedMedia(sock, msg);
  } catch (err) {
    media = null;
  }

  if (media) {
    const caption = media.caption || 'View-once media';

    if (media.type === 'image') return { payload: { image: media.buffer, caption } };
    if (media.type === 'video') return { payload: { video: media.buffer, caption } };
    if (media.type === 'audio') {
      return {
        payload: {
          audio: media.buffer,
          mimetype: media.quoted.audioMessage?.mimetype || 'audio/ogg; codecs=opus',
          ptt: !!media.quoted.audioMessage?.ptt
        }
      };
    }

    return { error: 'That view-once message type is not supported.' };
  }

  if (inner?.imageMessage || inner?.videoMessage || inner?.audioMessage) {
    return { error: 'I could not download that view-once media.' };
  }

  const text = extractText(inner);
  if (text) return { payload: { text } };

  return { error: 'That view-once message has no readable content.' };
}

const vvCommand: CommandDefinition = {
  name: 'vv',
  category: 'General',
  description: 'Reveal a view-once message',
  usage: 'vv (reply to a view-once message)',
  order: 32,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const result = await getViewOncePayload(sock, msg);

    if (result.missing) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vv (reply to a view-once message)', config.prefix)
      );
    }

    if (result.error) {
      return replies.reply(sock, msg, sender, replies.invalidInput(result.error));
    }

    try {
      return await sock.sendMessage(sender, result.payload, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

const vvpCommand: CommandDefinition = {
  name: 'vvp',
  category: 'General',
  description: 'Reveal a view-once message in private',
  usage: 'vvp (reply to a view-once message)',
  order: 35,
  handler: async ({ sock, msg, sender, userJid, isGroup }: CommandContext) => {
    const result = await getViewOncePayload(sock, msg);

    if (result.missing) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vvp (reply to a view-once message)', config.prefix)
      );
    }

    if (result.error) {
      return replies.reply(sock, msg, sender, replies.invalidInput(result.error));
    }

    try {
      await sock.sendMessage(userJid || sender, result.payload, { quoted: msg });

      if (isGroup) {
        return replies.plainReply(sock, msg, sender, '✓ Sent to your DM.');
      }

      return undefined;
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

module.exports = [getppCommand, vvCommand, vvpCommand];
