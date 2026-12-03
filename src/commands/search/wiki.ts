import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');

const USER_AGENT = 'ZephyrBot/2.0 (https://github.com/zelvarys/zephyrbot-md)';

interface WikiSummary {
  title?: string;
  displaytitle?: string;
  extract?: string;
  description?: string;
  thumbnail?: { source?: string };
  content_urls?: { desktop?: { page?: string } };
  type?: string;
}

interface WikiSearch {
  query?: { search?: Array<{ title?: string }> };
}

async function fetchSummary(query: string): Promise<WikiSummary | null> {
  const response = await getJson(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`,
    { headers: { 'User-Agent': USER_AGENT } }
  );

  if (!response.success || !response.data) return null;
  const summary = response.data as WikiSummary;
  if (!summary.extract || summary.type === 'disambiguation') return null;

  return summary;
}

async function findTitle(query: string): Promise<string | null> {
  const response = await getJson(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=1&origin=*`,
    { headers: { 'User-Agent': USER_AGENT } }
  );

  if (!response.success || !response.data) return null;
  const data = response.data as WikiSearch;
  return data.query?.search?.[0]?.title || null;
}

function buildCaption(summary: WikiSummary): string {
  const title = summary.title || summary.displaytitle || 'Wikipedia';
  const extract = (summary.extract || '').trim();
  const short = extract.length > 900 ? `${extract.slice(0, 900).trim()}...` : extract;
  const url = summary.content_urls?.desktop?.page;

  const lines = [`*${title}*`, short];
  if (url) lines.push(url);
  return lines.filter(Boolean).join('\n\n');
}

const wikiCommand: CommandDefinition = {
  name: 'wiki',
  category: 'Search',
  description: 'Search Wikipedia for a topic',
  usage: 'wiki <query>',
  order: 10,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const query = (fullText || '').trim();

    if (!query) {
      return replies.reply(sock, msg, sender, replies.missingInput('wiki <query>', config.prefix));
    }

    let summary = await fetchSummary(query);

    if (!summary) {
      const title = await findTitle(query);
      if (title) summary = await fetchSummary(title);
    }

    if (!summary) {
      return replies.reply(sock, msg, sender, replies.invalidInput('I could not find that on Wikipedia.'));
    }

    const caption = buildCaption(summary);
    const image = summary.thumbnail?.source;

    if (image) {
      try {
        return await sock.sendMessage(sender, { image: { url: image }, caption }, { quoted: msg });
      } catch (err) {
        // Fall back to text if the image cannot be downloaded.
      }
    }

    return replies.reply(sock, msg, sender, caption);
  }
};

module.exports = [wikiCommand];
