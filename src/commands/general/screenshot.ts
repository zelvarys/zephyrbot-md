import type { CommandContext, CommandDefinition } from '../../types/command';

const axios = require('axios');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');

const SCREENSHOT_API = 'https://image.thum.io/get/width/1200/crop/900/noanimate';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function parseTarget(raw: string): URL | null {
  const value = raw.trim();
  if (!value) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;

  try {
    const url = new URL(withScheme);

    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;

    url.hash = '';
    return url;
  } catch (err) {
    return null;
  }
}

const screenshotCommand: CommandDefinition = {
  name: 'screenshot',
  category: 'General',
  description: 'Take a screenshot of a website',
  usage: 'screenshot <url>',
  order: 34,
  handler: async (ctx: CommandContext) => {
    const target = parseTarget(ctx.fullText || '');

    if (!target) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.missingInput('screenshot <url>', config.prefix)
      );
    }

    try {
      const response = await axios.get(`${SCREENSHOT_API}/${target.toString()}`, {
        responseType: 'arraybuffer',
        timeout: 45000,
        maxContentLength: MAX_IMAGE_BYTES
      });

      const contentType = String(response.headers['content-type'] || '');

      if (!contentType.startsWith('image/')) {
        throw new Error('Screenshot service did not return an image');
      }

      const image = Buffer.from(response.data);

      if (image.length === 0 || image.length > MAX_IMAGE_BYTES) {
        throw new Error('Screenshot image is empty or too large');
      }

      return ctx.sock.sendMessage(
        ctx.sender,
        { image, caption: target.toString(), raw: true },
        { quoted: ctx.msg }
      );
    } catch (err) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('I could not take a screenshot of that site.')
      );
    }
  }
};

module.exports = [screenshotCommand];
