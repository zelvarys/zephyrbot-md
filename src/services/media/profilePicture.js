const { execFile } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { S_WHATSAPP_NET, jidNormalizedUser } = require('@whiskeysockets/baileys');

const execFilePromise = util.promisify(execFile);
const TEMP_DIR = path.join(__dirname, '../../../temp');

function ensureTemp() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function uniquePath(prefix, extension) {
  ensureTemp();
  const token = crypto.randomBytes(6).toString('hex');
  return path.join(TEMP_DIR, `${prefix}_${Date.now()}_${token}.${extension}`);
}

// Baileys' own profile-picture path asks sharp/jimp to resize the image.
// sharp is unavailable on Termux/android-arm64, so use ffmpeg for the same
// crop-and-resize step and send the resulting JPEG node directly.
async function prepareProfileJpeg(buffer) {
  const inputPath = uniquePath('pp_in', 'jpg');
  const outputPath = uniquePath('pp_out', 'jpg');

  fs.writeFileSync(inputPath, buffer);

  try {
    await execFilePromise('ffmpeg', [
      '-y',
      '-i', inputPath,
      '-vf', 'scale=640:640:force_original_aspect_ratio=increase,crop=640:640,setsar=1',
      '-map_metadata', '-1',
      '-pix_fmt', 'yuvj420p',
      '-frames:v', '1',
      '-q:v', '3',
      outputPath
    ], { timeout: 60000, maxBuffer: 10 * 1024 * 1024 });

    return fs.readFileSync(outputPath);
  } finally {
    for (const file of [inputPath, outputPath]) {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {
        // Best-effort cleanup.
      }
    }
  }
}

async function setProfilePicture(sock, jid, buffer) {
  const img = await prepareProfileJpeg(buffer);
  const selfJid = sock.user?.id || sock.authState?.creds?.me?.id;
  const targetJid = jidNormalizedUser(jid);
  const self = selfJid ? jidNormalizedUser(selfJid) : null;
  const target = self && targetJid === self ? undefined : targetJid;

  await sock.query({
    tag: 'iq',
    attrs: {
      to: S_WHATSAPP_NET,
      type: 'set',
      xmlns: 'w:profile:picture',
      ...(target ? { target } : {})
    },
    content: [
      {
        tag: 'picture',
        attrs: { type: 'image' },
        content: img
      }
    ]
  });
}

module.exports = { prepareProfileJpeg, setProfilePicture };
