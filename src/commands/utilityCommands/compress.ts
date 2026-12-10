const config = require('../../config');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const pino = require('pino');
const mediaProcessing = require('../../services/media/mediaProcessing');
const formatter = require('../../utils/commandFormat');
const { formatBytes } = require('../../utils/formatHelpers');
const replies = require('../../utils/replyHelpers');

async function handle(sock, msg, sender) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;

  const hasMedia =
    msg.message?.imageMessage ||
    msg.message?.videoMessage ||
    (quoted && (quoted.imageMessage || quoted.videoMessage));

  if (!hasMedia) {
    return sock.sendMessage(sender, {
      text: replies.missingInput('compress (reply to an image or video)', config.prefix, {
        command: 'compress',
        description: 'Shrinks an image or video by 50–80%.'
      })
    }, { quoted: msg });
  }

  const isImage = msg.message?.imageMessage || (quoted && quoted.imageMessage);
  const isVideo = msg.message?.videoMessage || (quoted && quoted.videoMessage);

  try {
    let originalBuffer;

    if (quoted) {
      originalBuffer = await downloadMediaMessage(
        {
          key: {
            remoteJid: sender,
            fromMe: false,
            id: ctx.stanzaId,
            participant: ctx.participant
          },
          message: quoted
        },
        'buffer',
        {},
        { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage }
      );
    } else {
      originalBuffer = await downloadMediaMessage(
        { key: msg.key, message: msg.message },
        'buffer',
        {},
        { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage }
      );
    }

    const originalSize = originalBuffer.length;

    const compressedBuffer = isImage
      ? await mediaProcessing.compressImage(originalBuffer)
      : await mediaProcessing.compressVideo(originalBuffer);

    const compressedSize = compressedBuffer.length;

    const caption = `✅ *${isImage ? 'Image' : 'Video'} Compressed!*

*Original:* ${formatBytes(originalSize)}
*Final size:* ${formatBytes(compressedSize)}`;

    await sock.sendMessage(sender, {
      [isImage ? 'image' : 'video']: compressedBuffer,
      caption: formatter.normalizeLegacy(caption),
      raw: true
    }, { quoted: msg });
  } catch (err) {
    console.error('Compress command error:', (err as Error).message);

    const hint = (err as Error).message.includes('ffmpeg') ? '\n*Install FFmpeg in Termux*' : '';

    await sock.sendMessage(sender, {
      text: `❌ Compression failed!${hint}`
    }, { quoted: msg });
  }
}

module.exports = { handle };
export {};
