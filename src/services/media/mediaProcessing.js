const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const ffmpeg = require('fluent-ffmpeg');
const QRCode = require('qrcode');

const execFileAsync = promisify(execFile);

const TEMP_DIR = path.join(__dirname, '../../../temp');
const FONT_PATH = '/system/fonts/DroidSans-Bold.ttf';

function ensureTemp() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function buildStickerExif(packName, publisher) {
  const data = Buffer.from(JSON.stringify({
    'sticker-pack-id': 'com.zephyrbot.stickers',
    'sticker-pack-name': packName,
    'sticker-pack-publisher': publisher,
    emojis: []
  }), 'utf8');

  const exif = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ]);

  exif.writeUInt32LE(data.length, 14);
  return Buffer.concat([exif, data]);
}

function webpCanvasSize(chunk, fourcc) {
  const payload = 8;

  if (fourcc === 'VP8 ') {
    if (chunk.length < payload + 10) return null;
    if (chunk[payload + 3] !== 0x9d || chunk[payload + 4] !== 0x01 || chunk[payload + 5] !== 0x2a) {
      return null;
    }
    return {
      width: chunk.readUInt16LE(payload + 6) & 0x3fff,
      height: chunk.readUInt16LE(payload + 8) & 0x3fff
    };
  }

  if (fourcc === 'VP8L') {
    if (chunk.length < payload + 5 || chunk[payload] !== 0x2f) return null;
    const bits = chunk.readUInt32LE(payload + 1);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1
    };
  }

  return null;
}

function addStickerMetadata(buffer, metadata = {}) {
  const packName = String(metadata.packName || '').trim();
  if (!packName) return buffer;
  if (
    buffer.length < 12 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return buffer;
  }

  const chunks = [];
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const end = offset + 8 + size + (size % 2);
    if (end > buffer.length) return buffer;
    chunks.push({ fourcc, data: buffer.subarray(offset, end) });
    offset = end;
  }

  if (offset !== buffer.length) return buffer;

  const cleaned = chunks.filter((chunk) => chunk.fourcc !== 'EXIF');
  const existingVp8x = cleaned.find((chunk) => chunk.fourcc === 'VP8X');

  if (existingVp8x) {
    const copy = Buffer.from(existingVp8x.data);
    copy[8] |= 0x08;
    existingVp8x.data = copy;
  } else {
    const imageChunk = cleaned.find((chunk) => chunk.fourcc === 'VP8 ' || chunk.fourcc === 'VP8L');
    if (!imageChunk) return buffer;

    const dims = webpCanvasSize(imageChunk.data, imageChunk.fourcc);
    if (!dims) return buffer;

    const vp8x = Buffer.alloc(18);
    vp8x.write('VP8X', 0, 4, 'ascii');
    vp8x.writeUInt32LE(10, 4);
    vp8x[8] = 0x08;
    vp8x.writeUIntLE(dims.width - 1, 12, 3);
    vp8x.writeUIntLE(dims.height - 1, 15, 3);
    cleaned.unshift({ fourcc: 'VP8X', data: vp8x });
  }

  const exif = buildStickerExif(packName, String(metadata.publisher || packName).trim());
  const exifChunk = Buffer.concat([
    Buffer.from('EXIF'),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    exif,
    exif.length % 2 === 0 ? Buffer.alloc(0) : Buffer.from([0])
  ]);
  exifChunk.writeUInt32LE(exif.length, 4);

  const result = Buffer.concat([
    buffer.subarray(0, 12),
    ...cleaned.map((chunk) => chunk.data),
    exifChunk
  ]);
  result.writeUInt32LE(result.length - 8, 4);
  return result;
}

// -------------------- Sticker --------------------

async function createSticker(mediaBuffer, isVideo, metadata = {}) {
  ensureTemp();

  const stamp = Date.now();
  const inputExt = isVideo ? 'mp4' : 'jpg';
  const inputPath = path.join(TEMP_DIR, `sticker_input_${stamp}.${inputExt}`);
  const outputPath = path.join(TEMP_DIR, `sticker_output_${stamp}.webp`);

  fs.writeFileSync(inputPath, mediaBuffer);

  try {
    await new Promise((resolve, reject) => {
      const cmd = ffmpeg(inputPath);

      if (isVideo) cmd.inputOptions(['-frames:v 1']);

      cmd
        .outputOptions([
          '-vf', 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512',
          '-lossless', '0',
          '-quality', '75'
        ])
        .output(outputPath)
        .on('end', resolve)
        .on('error', reject)
        .run();
    });

    const sticker = fs.readFileSync(outputPath);
    return addStickerMetadata(sticker, metadata);
  } finally {
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
    try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
  }
}

// -------------------- Compression --------------------

// JPEG quality on ffmpeg runs from 2 (best) to 31 (worst). Try a few
// qualities and keep the smallest result so compression never grows a file.
async function encodeImage(inputPath, outputPath, quality) {
  try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}

  await new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions([`-q:v ${quality}`])
      .output(outputPath)
      .on('end', resolve)
      .on('error', reject)
      .run();
  });

  return fs.readFileSync(outputPath);
}

async function compressImage(inputBuffer) {
  ensureTemp();

  const stamp = Date.now();
  const inputPath = path.join(TEMP_DIR, `img_in_${stamp}.jpg`);
  const outputPath = path.join(TEMP_DIR, `img_out_${stamp}.jpg`);

  fs.writeFileSync(inputPath, inputBuffer);

  try {
    let best = inputBuffer;
    let encodedAny = false;
    let firstError = null;

    for (const quality of [5, 15, 25]) {
      try {
        const candidate = await encodeImage(inputPath, outputPath, quality);
        encodedAny = true;

        if (candidate.length < best.length) best = candidate;
        if (best.length <= inputBuffer.length * 0.8) break;
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }

    if (!encodedAny && firstError) throw firstError;
    return best;
  } finally {
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
    try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
  }
}

async function encodeVideo(inputPath, outputPath, attempt) {
  try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}

  const scale = `scale=w='if(gt(iw,ih),min(${attempt.maxSide},iw),-2)':h='if(gt(iw,ih),-2,min(${attempt.maxSide},ih))'`;

  await new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .videoCodec('libx264')
      .audioCodec('aac')
      .outputOptions([
        `-crf ${attempt.crf}`,
        '-preset veryfast',
        '-vf',
        scale,
        '-b:a 64k',
        '-pix_fmt yuv420p',
        '-movflags +faststart'
      ])
      .output(outputPath)
      .on('end', resolve)
      .on('error', reject)
      .run();
  });

  return fs.readFileSync(outputPath);
}

// Try progressively stronger settings, never upscaling, and keep the
// smallest result. If nothing is smaller, the caller resends the original.
async function compressVideo(inputBuffer) {
  ensureTemp();

  const stamp = Date.now();
  const inputPath = path.join(TEMP_DIR, `vid_in_${stamp}.mp4`);
  const outputPath = path.join(TEMP_DIR, `vid_out_${stamp}.mp4`);

  fs.writeFileSync(inputPath, inputBuffer);

  try {
    let best = inputBuffer;
    let encodedAny = false;
    let firstError = null;
    const attempts = [
      { crf: 28, maxSide: 640 },
      { crf: 32, maxSide: 480 },
      { crf: 36, maxSide: 360 }
    ];

    for (const attempt of attempts) {
      try {
        const candidate = await encodeVideo(inputPath, outputPath, attempt);
        encodedAny = true;

        if (candidate.length < best.length) best = candidate;
        if (best.length <= inputBuffer.length * 0.85) break;
      } catch (err) {
        if (!firstError) firstError = err;
      }
    }

    if (!encodedAny && firstError) throw firstError;
    return best;
  } finally {
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
    try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
  }
}

// -------------------- View-once reveal --------------------

async function revealAndSend(sock, chatJid, mediaBuffer, isVideo, quotedMsg) {
  if (isVideo) {
    return sock.sendMessage(chatJid, { video: mediaBuffer }, { quoted: quotedMsg });
  }
  return sock.sendMessage(chatJid, { image: mediaBuffer }, { quoted: quotedMsg });
}

// -------------------- QR code --------------------

async function generateQrCode(text) {
  return QRCode.toBuffer(text, {
    width: 300,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#FFFFFF'
    }
  });
}

// -------------------- Media conversion --------------------

function uniquePath(prefix, extension) {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return path.join(TEMP_DIR, `${prefix}_${stamp}.${extension}`);
}

function cleanupFiles(paths) {
  for (const file of paths) {
    try {
      if (file && fs.existsSync(file)) fs.unlinkSync(file);
    } catch (err) {
      // Best-effort cleanup only.
    }
  }
}

async function runFfmpeg(args) {
  await execFileAsync(
    'ffmpeg',
    ['-y', '-hide_banner', '-loglevel', 'error', ...args],
    { timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
  );
}

async function runCommand(command, args, timeout = 60000) {
  return execFileAsync(command, args, {
    timeout,
    maxBuffer: 10 * 1024 * 1024
  });
}

async function webpFrameCount(inputPath) {
  try {
    const result = await runCommand('webpmux', ['-info', inputPath], 30000);
    const match = String(result.stdout || '').match(/Number of frames:\s*(\d+)/i);
    return match ? parseInt(match[1], 10) : 0;
  } catch (err) {
    return 0;
  }
}

async function webpToPng(inputPath, outputPath) {
  // Animated WebP is not supported by ffmpeg's native decoder. webpmux can
  // pull a frame out of an animation, and dwebp handles static files.
  const count = await webpFrameCount(inputPath);
  const framePath = uniquePath('webp_frame', 'webp');

  try {
    if (count > 1) {
      const frameIndex = Math.max(1, Math.ceil(count / 2));
      await runCommand('webpmux', ['-get', 'frame', String(frameIndex), inputPath, '-o', framePath], 30000);
      await runCommand('dwebp', [framePath, '-o', outputPath], 30000);
      return;
    }
  } catch (err) {
    // Fall through to direct decoding below.
  } finally {
    cleanupFiles([framePath]);
  }

  await runCommand('dwebp', [inputPath, '-o', outputPath], 30000);
}

async function webpToGif(inputPath, outputPath) {
  const prefix = `gif_frames_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const framePaths = [];

  try {
    const count = await webpFrameCount(inputPath);

    if (count <= 0) {
      const framePath = path.join(TEMP_DIR, `${prefix}_0001.png`);
      await runCommand('dwebp', [inputPath, '-o', framePath], 30000);
      framePaths.push(framePath);
    } else {
      for (let index = 1; index <= count; index++) {
        const frameWebp = uniquePath('gif_frame', 'webp');
        const framePng = path.join(TEMP_DIR, `${prefix}_${String(index).padStart(4, '0')}.png`);

        try {
          await runCommand(
            'webpmux',
            ['-get', 'frame', String(index), inputPath, '-o', frameWebp],
            30000
          );
          await runCommand('dwebp', [frameWebp, '-o', framePng], 30000);
          framePaths.push(framePng);
        } finally {
          cleanupFiles([frameWebp]);
        }
      }
    }

    if (framePaths.length === 0) {
      throw new Error('No frames decoded');
    }

    await runFfmpeg([
      '-framerate', '12',
      '-start_number', '1',
      '-i', path.join(TEMP_DIR, `${prefix}_%04d.png`),
      '-vf', 'scale=320:-1:flags=lanczos',
      '-loop', '0',
      '-an',
      outputPath
    ]);
  } finally {
    cleanupFiles(framePaths);
  }
}

async function convertToImage(inputBuffer, inputExtension, outputFormat = 'png') {
  ensureTemp();

  const inputPath = uniquePath('convert_in', inputExtension || 'bin');
  const outputPath = uniquePath('convert_out', outputFormat);
  fs.writeFileSync(inputPath, inputBuffer);

  try {
    if ((inputExtension || '').toLowerCase() === 'webp') {
      const pngPath = uniquePath('convert_frame', 'png');

      try {
        await webpToPng(inputPath, pngPath);

        if (outputFormat === 'png') {
          return fs.readFileSync(pngPath);
        }

        await runFfmpeg(['-i', pngPath, '-frames:v', '1', outputPath]);
      } finally {
        cleanupFiles([pngPath]);
      }
    }

    await runFfmpeg(['-i', inputPath, '-frames:v', '1', outputPath]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath]);
  }
}

async function convertToGif(inputBuffer, inputExtension) {
  ensureTemp();

  const inputPath = uniquePath('gif_in', inputExtension || 'bin');
  const outputPath = uniquePath('gif_out', 'gif');
  fs.writeFileSync(inputPath, inputBuffer);

  try {
    if ((inputExtension || '').toLowerCase() === 'webp') {
      await webpToGif(inputPath, outputPath);
      return fs.readFileSync(outputPath);
    }

    await runFfmpeg([
      '-i', inputPath,
      '-vf', 'fps=10,scale=320:-1:flags=lanczos',
      '-an',
      '-loop', '0',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath]);
  }
}


async function convertGifToVideo(inputBuffer) {
  ensureTemp();

  const inputPath = uniquePath('gifvideo_in', 'gif');
  const outputPath = uniquePath('gifvideo_out', 'mp4');
  fs.writeFileSync(inputPath, inputBuffer);

  try {
    await runFfmpeg([
      '-i', inputPath,
      '-vf', 'fps=15,scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-an',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '24',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath]);
  }
}

async function convertToMp3(inputBuffer, inputExtension) {
  ensureTemp();

  const inputPath = uniquePath('mp3_in', inputExtension || 'bin');
  const outputPath = uniquePath('mp3_out', 'mp3');
  fs.writeFileSync(inputPath, inputBuffer);

  try {
    await runFfmpeg([
      '-i', inputPath,
      '-vn',
      '-acodec', 'libmp3lame',
      '-q:a', '4',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath]);
  }
}

function wrapText(text, width) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines.join('\n');
}

async function createMeme(inputBuffer, inputExtension, topText, bottomText) {
  ensureTemp();

  const inputPath = uniquePath('meme_in', inputExtension || 'jpg');
  const outputPath = uniquePath('meme_out', 'jpg');
  const topPath = topText ? uniquePath('meme_top', 'txt') : null;
  const bottomPath = bottomText ? uniquePath('meme_bottom', 'txt') : null;

  fs.writeFileSync(inputPath, inputBuffer);
  if (topPath) fs.writeFileSync(topPath, wrapText(topText, 28));
  if (bottomPath) fs.writeFileSync(bottomPath, wrapText(bottomText, 28));

  const filters = ['scale=iw:ih'];

  if (topPath) {
    filters.push(
      `drawtext=fontfile=${FONT_PATH}:textfile=${topPath}:fontcolor=white:fontsize=52:borderw=4:bordercolor=black:x=(w-text_w)/2:y=24`
    );
  }

  if (bottomPath) {
    filters.push(
      `drawtext=fontfile=${FONT_PATH}:textfile=${bottomPath}:fontcolor=white:fontsize=52:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h-text_h-24`
    );
  }

  try {
    await runFfmpeg([
      '-i', inputPath,
      '-vf', filters.join(','),
      '-frames:v', '1',
      '-q:v', '2',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath, topPath, bottomPath]);
  }
}

async function createAttpSticker(text) {
  ensureTemp();

  const outputPath = uniquePath('attp_out', 'webp');
  const textPath = uniquePath('attp_text', 'txt');
  const clean = String(text).replace(/\s+/g, ' ').trim().slice(0, 40);
  const fontSize = Math.max(30, Math.min(72, Math.floor((512 / Math.max(1, clean.length)) * 1.5)));

  fs.writeFileSync(textPath, clean);

  try {
    await runFfmpeg([
      '-f', 'lavfi',
      '-i', 'color=c=0x111827:s=512x512:d=3:r=15',
      '-vf',
      `drawtext=fontfile=${FONT_PATH}:textfile=${textPath}:fontcolor=white:fontsize=${fontSize}:borderw=3:bordercolor=black:x=(w-text_w)/2:y=(h-text_h)/2+10*sin(2*PI*t):alpha='if(lt(t\\,0.4)\\,t/0.4\\,1)'`,
      '-an',
      '-c:v', 'libwebp',
      '-lossless', '0',
      '-quality', '75',
      '-loop', '0',
      '-t', '3',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([outputPath, textPath]);
  }
}

async function applyImageEffect(inputBuffer, inputExtension, filter) {
  ensureTemp();

  const inputPath = uniquePath('effect_in', inputExtension || 'jpg');
  const outputPath = uniquePath('effect_out', 'jpg');
  fs.writeFileSync(inputPath, inputBuffer);

  try {
    await runFfmpeg([
      '-i', inputPath,
      '-vf', filter,
      '-frames:v', '1',
      '-q:v', '2',
      outputPath
    ]);
    return fs.readFileSync(outputPath);
  } finally {
    cleanupFiles([inputPath, outputPath]);
  }
}

module.exports = {
  createSticker,
  compressImage,
  compressVideo,
  revealAndSend,
  generateQrCode,
  convertToImage,
  convertToGif,
  convertGifToVideo,
  convertToMp3,
  createMeme,
  createAttpSticker,
  applyImageEffect
};