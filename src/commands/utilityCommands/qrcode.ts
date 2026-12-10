const config = require('../../config');
const mediaProcessing = require('../../services/media/mediaProcessing');
const formatter = require('../../utils/commandFormat');
const replies = require('../../utils/replyHelpers');

async function handle(sock, msg, sender, userJid, fullText) {
  if (!fullText) {
    return sock.sendMessage(sender, {
      text: replies.missingInput(['qrcode <text>', 'qrcode <url>'], config.prefix, {
        command: 'qrcode',
        description: 'Create a QR code from text or a link.'
      })
    }, { quoted: msg });
  }

  try {
    const qrBuffer = await mediaProcessing.generateQrCode(fullText);

    const caption = `*Content:* ${fullText.substring(0, 100)}${fullText.length > 100 ? '...' : ''}`;

    await sock.sendMessage(sender, {
      image: qrBuffer,
      caption: formatter.normalizeLegacy(caption),
      raw: true
    }, { quoted: msg });
  } catch (err) {
    console.error('QRCode command error:', (err as Error).message);
    await sock.sendMessage(sender, {
      text: '❌ Failed to generate QR code'
    }, { quoted: msg });
  }
}

module.exports = { handle };
export {};
