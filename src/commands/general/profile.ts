import type { CommandContext, CommandDefinition } from '../../types/command';

const pino = require('pino');
const { downloadMediaMessage, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getContextInfo } = require('../../utils/targetHelpers');
const viewOnceStore = require('../../services/media/viewOnceStore');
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
  usage: 'getpp (reply)',
  order: 33,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const target = getContextInfo(msg)?.participant;

    if (!target) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('getpp (reply)', config.prefix)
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

function getViewOnceMedia(inner: any) {
  if (inner?.imageMessage) return { type: 'image', content: inner.imageMessage };
  if (inner?.videoMessage) return { type: 'video', content: inner.videoMessage };
  if (inner?.audioMessage) return { type: 'audio', content: inner.audioMessage };
  return null;
}

async function collectStream(stream: any): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}

function viewOnceDownloadKey(msg: any, sender: string, cached: any) {
  if (cached?.key) return { ...cached.key };

  const contextInfo = getContextInfo(msg) || {};

  return {
    remoteJid: sender || msg.key.remoteJid,
    fromMe: false,
    id: contextInfo.stanzaId,
    participant: contextInfo.participant
  };
}

async function tryViewOnceDownload(label: string, run: () => Promise<any>): Promise<Buffer | null> {
  try {
    const result = await run();

    if (Buffer.isBuffer(result)) return result.length ? result : null;

    const buffer = await collectStream(result);
    return buffer.length ? buffer : null;
  } catch (err: any) {
    console.error(`View-once download attempt (${label}) failed:`, err?.message || err);
    return null;
  }
}

async function downloadViewOnceBuffer(
  sock: any,
  key: any,
  raw: any,
  media: any
): Promise<Buffer | null> {
  const ctx: any = { logger: pino({ level: 'silent' }) };

  if (typeof sock.updateMediaMessage === 'function') {
    ctx.reuploadRequest = (message: any) => sock.updateMediaMessage(message);
  }

  const candidates = [
    { label: 'raw', message: raw },
    { label: 'media', message: { [`${media.type}Message`]: media.content } }
  ];

  for (const candidate of candidates) {
    const buffer = await tryViewOnceDownload(`standalone ${candidate.label}`, () =>
      downloadMediaMessage({ key, message: candidate.message }, 'buffer', {}, ctx)
    );

    if (buffer) return buffer;

    if (
      typeof sock.downloadMediaMessage === 'function' &&
      sock.downloadMediaMessage !== downloadMediaMessage
    ) {
      const socketBuffer = await tryViewOnceDownload(`socket ${candidate.label}`, () =>
        sock.downloadMediaMessage({ key, message: candidate.message }, 'buffer', {}, ctx)
      );

      if (socketBuffer) return socketBuffer;
    }
  }

  const buffer = await tryViewOnceDownload('content', () =>
    typeof sock.downloadContentFromMessage === 'function'
      ? sock.downloadContentFromMessage(media.content, media.type, {})
      : downloadContentFromMessage(media.content, media.type, {})
  );

  if (buffer) return buffer;

  console.error('View-once media download failed for all attempts.');
  return null;
}

async function getViewOncePayload(sock: any, msg: any, sender: string) {
  const contextInfo = getContextInfo(msg) || {};
  const cached = viewOnceStore.get(contextInfo.stanzaId);
  const raw = cached?.message || getRawQuotedMessage(msg);

  if (!raw) return { missing: true };
  if (!isViewOnceMessage(raw)) {
    return { error: 'The replied message is not a view-once media.' };
  }

  const inner = unwrapMessage(raw);
  const media = getViewOnceMedia(inner);

  if (media) {
    if (!media.content?.url && !media.content?.directPath) {
      return { error: 'That view-once media has expired.' };
    }

    const key = viewOnceDownloadKey(msg, sender, cached);
    const buffer = await downloadViewOnceBuffer(sock, key, raw, media);

    if (!buffer) {
      return { error: 'I could not reveal that view-once media.' };
    }

    if (media.type === 'image' || media.type === 'video') {
      const payload: any = {
        [media.type]: buffer
      };

      if (media.content.mimetype) payload.mimetype = media.content.mimetype;

      return { payload };
    }

    return {
      payload: {
        audio: buffer,
        mimetype: media.content.mimetype || 'audio/ogg; codecs=opus',
        ptt: media.content.ptt !== false
      }
    };
  }

  const text = extractText(inner);
  if (text) return { payload: { text } };

  return { error: 'That view-once message has no readable content.' };
}

const vvCommand: CommandDefinition = {
  name: 'vv',
  category: 'General',
  description: 'Reveal a view-once message',
  usage: 'vv (reply message)',
  order: 32,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const result = await getViewOncePayload(sock, msg, sender);

    if (result.missing) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vv (reply message)', config.prefix)
      );
    }

    if (result.error) {
      return replies.reply(sock, msg, sender, replies.invalidInput(result.error));
    }

    try {
      const isText = Boolean(result.payload?.text);
      const payload = isText ? { ...result.payload, raw: true } : result.payload;
      const options = isText ? undefined : { quoted: msg };
      return await sock.sendMessage(sender, payload, options);
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

const vvpCommand: CommandDefinition = {
  name: 'vvp',
  category: 'General',
  description: 'Reveal a view-once message in private',
  usage: 'vvp (reply message)',
  order: 35,
  handler: async ({ sock, msg, sender, userJid, isGroup }: CommandContext) => {
    const result = await getViewOncePayload(sock, msg, sender);

    if (result.missing) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('vvp (reply message)', config.prefix)
      );
    }

    if (result.error) {
      return replies.reply(sock, msg, sender, replies.invalidInput(result.error));
    }

    try {
      const isText = Boolean(result.payload?.text);
      const payload = isText ? { ...result.payload, raw: true } : result.payload;
      const options = isText ? undefined : { quoted: msg };
      await sock.sendMessage(userJid || sender, payload, options);

      if (isGroup) {
        return replies.plainReply(sock, msg, sender, '✓ Done');
      }

      return undefined;
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

module.exports = [getppCommand, vvCommand, vvpCommand];
