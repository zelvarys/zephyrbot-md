import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const formatter = require('../../utils/commandFormat');
const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');

interface KitsuAnime {
  attributes?: {
    canonicalTitle?: string;
    synopsis?: string;
    averageRating?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    episodeCount?: number;
    posterImage?: { medium?: string; large?: string };
  };
}

const animeCommand: CommandDefinition = {
  name: 'animesearch',
  category: 'Search',
  description: 'Search for an anime',
  usage: 'animesearch <title>',
  order: 11,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const query = (fullText || '').trim();

    if (!query) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('animesearch <title>', config.prefix)
      );
    }

    const response = await getJson(
      `https://kitsu.io/api/edge/anime?filter%5Btext%5D=${encodeURIComponent(query)}&page%5Blimit%5D=1`,
      { headers: { Accept: 'application/vnd.api+json' } }
    );

    if (!response.success || !response.data) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    const anime = response.data?.data?.[0] as KitsuAnime | undefined;
    const attributes = anime?.attributes;

    if (!attributes) {
      return replies.reply(sock, msg, sender, replies.invalidInput('I could not find that anime.'));
    }

    const title = attributes.canonicalTitle || query;
    const synopsis = (attributes.synopsis || '')
      .replace(/\s*\(source:\s*crunchyroll\)\s*/gi, ' ')
      .trim();
    const short = synopsis.length > 800 ? `${synopsis.slice(0, 800).trim()}...` : synopsis;
    const episodes = attributes.episodeCount ? String(attributes.episodeCount) : 'N/A';
    const ratingValue = Number.parseFloat(attributes.averageRating || '');
    const rating = Number.isFinite(ratingValue)
      ? `${(ratingValue / 10).toFixed(1).replace(/\.0$/, '')}/10`
      : 'N/A';
    const status = attributes.status || 'N/A';
    const start = attributes.startDate || 'N/A';
    const end = attributes.endDate || 'N/A';

    const header = [`*${title}*`, short].filter(Boolean).join('\n');
    const details = [
      `*Total Episodes:* ${episodes}`,
      `*Rating:* ${rating}`,
      `*Status:* ${status}`,
      `*Aired:* ${start} to ${end}`
    ].join('\n');
    const caption = `${header}\n\n${details}`;

    const image = attributes.posterImage?.large || attributes.posterImage?.medium;

    if (image) {
      try {
        return await sock.sendMessage(sender, {
          image: { url: image },
          caption: formatter.normalizeLegacy(caption),
          raw: true
        }, { quoted: msg });
      } catch (err) {
        // Fall back to text if the image cannot be downloaded.
      }
    }

    return replies.rawReply(sock, msg, sender, caption);
  }
};

module.exports = [animeCommand];
