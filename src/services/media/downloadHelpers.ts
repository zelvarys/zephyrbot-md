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

module.exports = { getMediaType, getCaption, downloadQuotedMedia };

export {};
