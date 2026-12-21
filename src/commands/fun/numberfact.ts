import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');

const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const MAX_NUMBER = 1000000000;
const BLOCKED_SECTION = /^(references?|external links|see also|further reading|sources|notes|explanatory footnotes|citations|bibliography|footnotes|works cited)$/i;
const MATH_SECTION = /\b(mathematics|mathematical|math|properties|calculations?|divisibility|geometry|algebra|number theory|arithmetic|integers? from|integers? between)\b/i;
const LOW_VALUE_SECTION = /^(evolution of the .*digit|as a word|as a written digit.*|as a digit|symbols? and representation|numeral systems?|list of basic calculations|basic calculations|decimal calculations|modern usage|modern typefaces|see also|integers? from .*)$/i;
const PREFERRED_SECTION = /(popular culture|culture|religion|mytholog|wisdom|sports?|music|films?|movies?|literature|books?|education|history|classical antiquity|media|games|computing|technology|internet|art|architecture|society|beliefs|superstition|symbolism|legends?|folklore|japan|china|india|england|language)/i;
const SECONDARY_SECTION = /(science|psychology|timekeeping|other fields|mystical|lucky|unlucky|engineering|medicine|space|astronomy|biology|chemistry|physics|nature|animals?|business|economy|law|politics|countries|country|places|people)/i;
const CONTEXT_START = /^(Unfortunately|Thus|Therefore|However|This|These|It|They|He|She|Its|Their|Such|There|As a result|Because|For example|In addition|Also|Similarly|Consequently|Nevertheless|Nonetheless|Meanwhile|Moreover|Furthermore|The latter|The former)\b/i;
const MATH_LANGUAGE = /\b(only number (?:to|that)|sum of|product of|divisible by|prime number|composite number|perfect number|integer|polygon|polygons|vertices|magic constant|congruent|modulo|factorial|coefficient|polynomial|equation|theorem|lemma|axiom|hypercube|tesseract)\b/i;

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function send(ctx: CommandContext, text: string) {
  return ctx.sock.sendMessage(
    ctx.sender,
    { text: String(text ?? '').trim(), raw: true },
    { quoted: ctx.msg }
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSentences(text: string): string[] {
  let value = String(text || '').replace(/\s+/g, ' ').trim();
  value = value.replace(/\b(e\.g|i\.e|vs|etc|Mr|Mrs|Ms|Dr|Prof|St|Mt|No|Vol|pp|lit|ca|approx)\./gi, '$1\u0000');
  value = value.replace(/\b([A-Z])\./g, '$1\u0000');
  return value
    .replace(/([.!?])\s+(?=[“"']?[A-Z0-9])/g, '$1\n')
    .replace(/\u0000/g, '.')
    .split('\n')
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function mentionsNumber(text: string, number: string, alias: string | null): boolean {
  if (new RegExp(`(?<!\\d)${escapeRegExp(number)}(?!\\d)`).test(text)) return true;
  if (!alias) return false;
  const aliasPattern = escapeRegExp(alias).replace(/[-\s]+/g, '[-\\s]+');
  return new RegExp(`\\b${aliasPattern}\\b`, 'i').test(text);
}

function isValidFactSentence(sentence: string, number: string, alias: string | null): boolean {
  if (sentence.length < 35 || sentence.length > 300) return false;
  if (!/[.!?]["')\]]?$/.test(sentence)) return false;
  if (MATH_LANGUAGE.test(sentence)) return false;
  if (CONTEXT_START.test(sentence) && !mentionsNumber(sentence, number, alias)) return false;
  const openParens = (sentence.match(/\(/g) || []).length;
  const closeParens = (sentence.match(/\)/g) || []).length;
  return openParens === closeParens;
}

function numberAlias(extract: string, number: string): string | null {
  const match = extract.match(new RegExp(`^\\s*${escapeRegExp(number)}\\s*\\(([^)]+)\\)`));
  if (!match) return null;
  return match[1].split(',')[0].replace(/\s+/g, ' ').trim() || null;
}

function extractNumberFact(extract: string, number: string, previous: string | null = null): string | null {
  const stack: Array<{ level: number; title: string }> = [];
  const candidates: Array<{ score: number; sentence: string }> = [];
  const alias = numberAlias(extract, number);

  function inspectBlock(path: string[], text: string) {
    if (path.length === 0) return;
    if (path.some((title) => BLOCKED_SECTION.test(title) || MATH_SECTION.test(title) || LOW_VALUE_SECTION.test(title))) {
      return;
    }

    const joined = path.join(' / ');
    const score = PREFERRED_SECTION.test(joined) ? 3 : SECONDARY_SECTION.test(joined) ? 2 : 1;
    const first = splitSentences(text)[0];
    if (!first || !isValidFactSentence(first, number, alias)) return;
    candidates.push({ score, sentence: first });
  }

  for (const rawLine of String(extract || '').replace(/\r/g, '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = line.match(/^(={2,6})\s*(.*?)\s*\1$/);
    if (heading) {
      const level = heading[1].length;
      while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, title: heading[2] });
      continue;
    }

    inspectBlock(stack.map((item) => item.title), line);
  }

  if (candidates.length === 0) return null;
  const pool = candidates.filter((candidate) => candidate.score >= 2);
  const usable = pool.length > 0 ? pool : candidates;
  const matching = usable.filter((candidate) => mentionsNumber(candidate.sentence, number, alias));
  const options = matching.length > 0 ? matching : usable;
  const unique = [...new Map(options.map((candidate) => [candidate.sentence, candidate])).values()];
  const fresh = unique.filter((candidate) => candidate.sentence !== previous);
  return pick(fresh.length > 0 ? fresh : unique).sentence;
}

type NumberFactResult =
  | { kind: 'ok'; fact: string }
  | { kind: 'not_found' }
  | { kind: 'error' };

async function fetchNumberFact(number: number, previous: string | null = null): Promise<NumberFactResult> {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts',
    explaintext: '1',
    exsectionformat: 'wiki',
    redirects: '1',
    format: 'json',
    titles: `${number} (number)`
  });
  const response = await getJson(`${WIKIPEDIA_API}?${params.toString()}`, {
    headers: { 'User-Agent': config.botUserAgentFull }
  });

  if (!response.success || !response.data) return { kind: 'error' };

  const pages = response.data?.query?.pages;
  if (!pages || typeof pages !== 'object') return { kind: 'not_found' };

  const page = Object.values(pages)[0] as { title?: string; extract?: string; missing?: unknown } | undefined;
  if (!page || Object.prototype.hasOwnProperty.call(page, 'missing')) return { kind: 'not_found' };

  const title = String(page.title || '').trim();
  if (title !== String(number) && title !== `${number} (number)`) return { kind: 'not_found' };

  const extract = String(page.extract || '').trim();
  if (!extract) return { kind: 'not_found' };

  const fact = extractNumberFact(extract, String(number), previous);
  return fact ? { kind: 'ok', fact } : { kind: 'not_found' };
}

const recentFacts = new Map<string, string>();

const numberfactCommand: CommandDefinition = {
  name: 'numberfact',
  category: 'Fun',
  description: 'Get a fun fact about a number',
  usage: 'numberfact <digit>',
  order: 25,
  handler: async (ctx) => {
    const raw = String(ctx.args?.[0] ?? '').trim();

    if (!raw) {
      return send(ctx, replies.missingInput('numberfact <digit>', config.prefix));
    }

    if (!/^-?\d+$/.test(raw)) {
      return send(ctx, replies.invalidInput('Please provide a whole number.'));
    }

    const number = Math.abs(Number(raw));
    if (!Number.isSafeInteger(number) || number > MAX_NUMBER) {
      return send(ctx, replies.invalidInput('Please use a number below one billion.'));
    }

    const key = `${ctx.sender}:${number}`;
    const result = await fetchNumberFact(number, recentFacts.get(key) || null);
    if (result.kind === 'ok') {
      recentFacts.set(key, result.fact);
      if (recentFacts.size > 500) {
        const oldest = recentFacts.keys().next().value;
        if (oldest !== undefined) recentFacts.delete(oldest);
      }
      return send(ctx, result.fact);
    }
    if (result.kind === 'error') return send(ctx, replies.unavailable());

    return send(ctx, replies.invalidInput(`I could not find a fun fact for ${number}.`));
  }
};

module.exports = [numberfactCommand];
