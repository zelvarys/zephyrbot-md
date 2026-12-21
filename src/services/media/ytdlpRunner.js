const { execFile } = require('child_process');
const util = require('util');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const execFilePromise = util.promisify(execFile);

const TEMP_DIR = path.join(__dirname, '../../../temp');
const TIMEOUT_MS = 300000;

function ensureTemp() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Every invocation gets its own folder. Without this, two simultaneous
// downloads would race each other in the shared temp directory and one
// could return the other's file.
function makeWorkDir() {
  ensureTemp();
  const token = crypto.randomBytes(6).toString('hex');
  const dir = path.join(TEMP_DIR, `yt_${Date.now()}_${token}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dir) {
  try {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Nothing to do — OS will clean up eventually.
  }
}

function findOutput(dir, extension) {
  const entries = fs.readdirSync(dir);
  const match = entries.find((f) => f.endsWith(extension));
  return match ? path.join(dir, match) : null;
}

function readTextFile(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

async function needsVideoTranscode(file) {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (extension !== 'mp4') return true;

  try {
    const { stdout } = await execFilePromise('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name',
      '-of', 'json',
      file
    ], { timeout: 30000, maxBuffer: 1024 * 1024 });

    const streams = JSON.parse(stdout).streams || [];
    const video = streams.find((stream) => stream.codec_type === 'video');
    const audio = streams.find((stream) => stream.codec_type === 'audio');

    if (!video || video.codec_name !== 'h264') return true;
    return Boolean(audio && audio.codec_name !== 'aac');
  } catch {
    return true;
  }
}

async function normalizeVideo(file, workDir) {
  if (!(await needsVideoTranscode(file))) return file;

  const output = path.join(workDir, 'whatsapp.mp4');

  await execFilePromise('ffmpeg', [
    '-y',
    '-i', file,
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    output
  ], { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });

  return output;
}

async function downloadVideo(url) {
  const workDir = makeWorkDir();
  const template = path.join(workDir, 'video.%(ext)s');
  const titleFile = path.join(workDir, 'title.txt');

  const args = [
    '--js-runtimes', 'deno',
    '-f', 'bv*[height<=720]+ba/b[height<=720]',
    '-S', 'vcodec:h264,acodec:aac',
    '--merge-output-format', 'mp4',
    '--print-to-file', '%(title)s', titleFile,
    '--no-playlist',
    '--no-warnings',
    '-o', template,
    url
  ];

  try {
    await execFilePromise('yt-dlp', args, { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });

    let file = findOutput(workDir, '.mp4') || findOutput(workDir, '.mkv') || findOutput(workDir, '.webm');
    if (!file) throw new Error('yt-dlp produced no output file');

    file = await normalizeVideo(file, workDir);
    const buffer = fs.readFileSync(file);

    return { success: true, buffer, title: readTextFile(titleFile), type: 'video/mp4' };
  } catch (err) {
    console.error('yt-dlp video error:', err.message);
    return { success: false, error: 'YouTube download failed' };
  } finally {
    cleanupDir(workDir);
  }
}

async function downloadAudio(url) {
  const workDir = makeWorkDir();
  const template = path.join(workDir, 'audio.%(ext)s');
  const titleFile = path.join(workDir, 'title.txt');

  const args = [
    '--js-runtimes', 'deno',
    '-x', '--audio-format', 'mp3', '--audio-quality', '128k',
    '--print-to-file', '%(title)s', titleFile,
    '--no-playlist',
    '--no-warnings',
    '-o', template,
    url
  ];

  try {
    await execFilePromise('yt-dlp', args, { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });

    const file = findOutput(workDir, '.mp3');
    if (!file) throw new Error('yt-dlp produced no mp3');

    const buffer = fs.readFileSync(file);

    return { success: true, buffer, title: readTextFile(titleFile), format: 'mp3' };
  } catch (err) {
    console.error('yt-dlp audio error:', err.message);
    return { success: false, error: 'Music download failed' };
  } finally {
    cleanupDir(workDir);
  }
}

function mimeForExtension(extension) {
  const map = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mkv: 'video/x-matroska',
    mov: 'video/quicktime',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    wav: 'audio/wav',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    pdf: 'application/pdf',
    zip: 'application/zip'
  };

  return map[String(extension).toLowerCase()] || 'application/octet-stream';
}

async function downloadMedia(url) {
  const workDir = makeWorkDir();
  const template = path.join(workDir, 'media.%(ext)s');
  const titleFile = path.join(workDir, 'title.txt');

  const args = [
    '-S', 'vcodec:h264,acodec:aac',
    '--merge-output-format', 'mp4',
    '--print-to-file', '%(title)s', titleFile,
    '--no-playlist',
    '--no-warnings',
    '-o', template,
    url
  ];

  try {
    await execFilePromise('yt-dlp', args, { timeout: TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });

    const entries = fs.readdirSync(workDir).filter(
      (name) => name !== 'title.txt' && !name.endsWith('.part') && !name.endsWith('.ytdl')
    );

    if (entries.length === 0) throw new Error('yt-dlp produced no output file');

    const fileName = entries[0];
    const file = path.join(workDir, fileName);
    const extension = path.extname(fileName).slice(1);
    let type = mimeForExtension(extension);
    let outputFile = file;
    let outputName = fileName;

    if (type.startsWith('video/')) {
      outputFile = await normalizeVideo(file, workDir);
      if (outputFile !== file) {
        type = 'video/mp4';
        outputName = 'media.mp4';
      }
    }

    const buffer = fs.readFileSync(outputFile);

    return {
      success: true,
      buffer,
      title: readTextFile(titleFile),
      fileName: outputName,
      type
    };
  } catch (err) {
    console.error('yt-dlp media error:', err.message);
    return { success: false, error: 'Download failed' };
  } finally {
    cleanupDir(workDir);
  }
}

async function getInfo(url) {
  const attempts = [
    {
      prefix: ['--extractor-args', 'youtube:player_client=android_vr'],
      timeout: 60000
    },
    {
      prefix: [],
      timeout: 120000
    }
  ];

  for (const attempt of attempts) {
    const args = [
      ...attempt.prefix,
      '--js-runtimes', 'deno',
      '--dump-single-json',
      '--skip-download',
      '--no-playlist',
      '--no-warnings',
      url
    ];

    try {
      const { stdout } = await execFilePromise('yt-dlp', args, {
        timeout: attempt.timeout,
        maxBuffer: 20 * 1024 * 1024
      });
      return JSON.parse(stdout);
    } catch (err) {
      console.error('yt-dlp info error:', err.message);
    }
  }

  return null;
}

function firstSearchEntry(value) {
  if (value && Array.isArray(value.entries) && value.entries.length > 0) {
    return value.entries[0];
  }
  return value;
}

async function searchInfo(query) {
  const attempts = [
    {
      prefix: ['--extractor-args', 'youtube:player_client=android_vr'],
      timeout: 60000
    },
    {
      prefix: [],
      timeout: 120000
    }
  ];

  for (const attempt of attempts) {
    const args = [
      ...attempt.prefix,
      '--js-runtimes', 'deno',
      '--dump-single-json',
      '--skip-download',
      '--no-warnings',
      `ytsearch1:${query}`
    ];

    try {
      const { stdout } = await execFilePromise('yt-dlp', args, {
        timeout: attempt.timeout,
        maxBuffer: 20 * 1024 * 1024
      });
      const entry = firstSearchEntry(JSON.parse(stdout));
      if (entry && entry.title) return entry;
    } catch (err) {
      console.error('yt-dlp search error:', err.message);
    }
  }

  return null;
}

module.exports = { downloadVideo, downloadAudio, downloadMedia, getInfo, searchInfo };