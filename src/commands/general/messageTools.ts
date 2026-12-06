import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getQuotedMessage } = require('../../utils/messageHelpers');
const { getCaption, downloadQuotedMedia } = require('../../services/media/downloadHelpers');

const quotedCommand: CommandDefinition = {
  name: 'quoted',
  category: 'General',
  description: 'Show the text of a quoted message',
  usage: 'quoted (reply to a message)',
  order: 37,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const quoted = getQuotedMessage(msg);

    if (!quoted) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('quoted (reply to a message)', config.prefix)
      );
    }

    const text =
      quoted.conversation ||
      quoted.extendedTextMessage?.text ||
      getCaption(quoted);

    if (!text) {
      return replies.reply(sock, msg, sender, 'The quoted message has no text.');
    }

    const block = text
      .split('\n')
      .map((line: string) => `> ${line}`)
      .join('\n');

    return replies.reply(sock, msg, sender, block);
  }
};

const repostCommand: CommandDefinition = {
  name: 'repost',
  category: 'General',
  description: 'Repost the replied message',
  usage: 'repost (reply to a message)',
  order: 38,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const quoted = getQuotedMessage(msg);

    if (!quoted) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('repost (reply to a message)', config.prefix)
      );
    }

    const media = await downloadQuotedMedia(sock, msg);

    if (!media) {
      const text =
        quoted.conversation ||
        quoted.extendedTextMessage?.text ||
        getCaption(quoted);

      if (!text) {
        return replies.reply(sock, msg, sender, replies.unavailable());
      }

      return replies.reply(sock, msg, sender, text);
    }

    try {
      const payload: any = {};

      if (media.type === 'image') payload.image = media.buffer;
      if (media.type === 'video') payload.video = media.buffer;
      if (media.type === 'audio') payload.audio = media.buffer;
      if (media.type === 'sticker') payload.sticker = media.buffer;

      if (media.type === 'document') {
        payload.document = media.buffer;
        payload.fileName = media.quoted.documentMessage?.fileName || 'file';
        payload.mimetype = media.quoted.documentMessage?.mimetype || 'application/octet-stream';
      }

      if (media.caption) payload.caption = media.caption;

      return await sock.sendMessage(sender, payload, { quoted: msg });
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

function extensionFor(type: string, quoted: any): string {
  if (type === 'image') return 'jpg';
  if (type === 'video') return 'mp4';
  if (type === 'audio') return 'mp3';
  if (type === 'sticker') return 'webp';
  if (type === 'document') {
    const name = quoted?.documentMessage?.fileName || '';
    const match = name.match(/\.([a-z0-9]+)$/i);
    return match ? match[1] : 'bin';
  }
  return 'bin';
}

const urlCommand: CommandDefinition = {
  name: 'url',
  category: 'General',
  description: 'Upload replied media or shorten a URL',
  usage: 'url (reply to media) or url <link>',
  order: 39,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const media = await downloadQuotedMedia(sock, msg);

    if (media) {
      const fetchFn = (globalThis as any).fetch;
      const FormDataCtor = (globalThis as any).FormData;
      const BlobCtor = (globalThis as any).Blob;

      if (!fetchFn || !FormDataCtor || !BlobCtor) {
        return replies.reply(sock, msg, sender, replies.unavailable());
      }

      try {
        const extension = extensionFor(media.type, media.quoted);
        const form = new FormDataCtor();
        form.append('file', new BlobCtor([media.buffer]), `upload.${extension}`);

        const response = await fetchFn('https://tmpfiles.org/api/v1/upload', {
          method: 'POST',
          body: form
        });
        const payload = await response.json();
        const uploaded = payload?.data?.url;

        if (!uploaded) {
          return replies.reply(sock, msg, sender, replies.unavailable());
        }

        const direct = String(uploaded).replace('https://tmpfiles.org/', 'https://tmpfiles.org/dl/');
        return replies.reply(sock, msg, sender, `*Uploaded*\n${direct}`);
      } catch (err) {
        return replies.reply(sock, msg, sender, replies.unavailable());
      }
    }

    const text = (fullText || '').trim();
    const match = text.match(/https?:\/\/\S+/i);

    if (!match) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput(
          ['url (reply to media)', 'url <link>'],
          config.prefix
        )
      );
    }

    const fetchFn = (globalThis as any).fetch;

    if (!fetchFn) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    try {
      const response = await fetchFn(
        `https://tinyurl.com/api-create.php?url=${encodeURIComponent(match[0])}`
      );
      const short = (await response.text()).trim();

      if (!short.startsWith('http')) {
        return replies.reply(sock, msg, sender, replies.unavailable());
      }

      return replies.reply(sock, msg, sender, `*Short URL*\n${short}`);
    } catch (err) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }
  }
};

module.exports = [quotedCommand, repostCommand, urlCommand];
