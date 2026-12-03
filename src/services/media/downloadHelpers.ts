const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const { getQuotedMessage } = require('../../utils/messageHelpers');
const { getContextInfo } = require('../../utils/targetHelpers');

function getMediaType(message: any): string | null {
  if (!message) return null;
  if (message.imageMessage) return 'image';
  if (message.videoMessage) return 'video';
  if (message.audioMessage) return 'audio';
  if (message.stickerMessage) return 'sticker';
  if (message.documentMessage) return 'document';
  return null;
}

function getCaption(message: any): string {
  return (
    message?.imageMessage?.caption ||
    message?.videoMessage?.caption ||
    message?.documentMessage?.caption ||
    ''
  );
}

async function downloadQuotedMedia(sock: any, msg: any): Promise<any> {
  const contextInfo = getContextInfo(msg);
  const quoted = getQuotedMessage(msg);
  if (!quoted) return null;

  const type = getMediaType(quoted);
  if (!type) return null;

  const buffer = await downloadMediaMessage(
    {
      key: {
        remoteJid: msg.key.remoteJid,
        fromMe: false,
        id: contextInfo?.stanzaId,
        participant: contextInfo?.participant
      },
      message: quoted
    },
    'buffer',
    {},
    {
      logger: pino({ level: 'silent' }),
      reuploadRequest: sock.updateMediaMessage
    }
  );

  if (!buffer || !buffer.length) return null;

  return { buffer, quoted, type, caption: getCaption(quoted), contextInfo };
}

function extensionForMedia(media: any): string {
  const quoted = media?.quoted || {};
  const mime =
    quoted.imageMessage?.mimetype ||
    quoted.videoMessage?.mimetype ||
    quoted.audioMessage?.mimetype ||
    quoted.documentMessage?.mimetype ||
    '';

  if (media?.type === 'image') {
    if (mime.includes('png')) return 'png';
    if (mime.includes('webp')) return 'webp';
    return 'jpg';
  }

  if (media?.type === 'video') return 'mp4';

  if (media?.type === 'audio') {
    if (mime.includes('mpeg')) return 'mp3';
    if (mime.includes('mp4')) return 'm4a';
    return 'ogg';
  }

  if (media?.type === 'sticker') return 'webp';

  if (media?.type === 'document') {
    const name = quoted.documentMessage?.fileName || '';
    const match = name.match(/\.([a-z0-9]+)$/i);
    return match ? match[1] : 'bin';
  }

  return 'bin';
}

module.exports = { getMediaType, getCaption, downloadQuotedMedia, extensionForMedia };

export {};
