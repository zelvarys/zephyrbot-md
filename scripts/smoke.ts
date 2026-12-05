const globalState = require('../src/core/globalState');

globalState.initialize();

const registry = require('../src/core/commandRegistry');
const { load } = require('../src/utils/contentLoader');
const { isWord } = require('../src/utils/wordValidator');

registry.loadAll();

const commands = registry.all();
const problems = registry.getProblems();

console.log(`Registered commands: ${commands.length}`);

for (const entry of registry.menuCategories()) {
  console.log(`- ${entry.category}: ${entry.commands.length}`);
}

if (problems.length > 0) {
  console.error('\nProblems:');
  for (const problem of problems) {
    console.error(`- ${problem}`);
  }
  process.exit(1);
}

if (commands.length === 0) {
  console.error('\nNo commands registered.');
  process.exit(1);
}

const contentProblems: string[] = [];

function expectContent(condition: unknown, message: string): void {
  if (!condition) contentProblems.push(message);
}

function checkStringList(name: string): string[] {
  const list = load(name);
  expectContent(Array.isArray(list) && list.length > 0, `${name} must be a non-empty array`);
  if (!Array.isArray(list)) return [];

  const strings = list.filter((entry: unknown) => typeof entry === 'string' && entry.trim().length > 0);
  expectContent(strings.length === list.length, `${name} contains non-string or empty entries`);
  expectContent(new Set(strings).size === strings.length, `${name} contains duplicate entries`);
  return strings;
}

for (const name of ['proverbs', 'compliments', 'roasts', 'truths', 'wyr']) {
  checkStringList(name);
}

const wordle = checkStringList('wordle');
expectContent(wordle.every((word) => /^[a-z]{5}$/.test(word)), 'wordle contains invalid words');
expectContent(wordle.every((word) => isWord(word)), 'wordle contains words missing from the dictionary');

const starters = checkStringList('wordchain_starters');
expectContent(starters.every((word) => /^[a-z]{3,9}$/.test(word)), 'wordchain_starters contains invalid words');
expectContent(starters.every((word) => isWord(word)), 'wordchain_starters contains words missing from the dictionary');

const riddles = load('riddles');
expectContent(Array.isArray(riddles) && riddles.length > 0, 'riddles must be a non-empty array');
expectContent(
  Array.isArray(riddles) && riddles.every((entry: any) => entry?.question && entry?.answer),
  'riddles contains incomplete entries'
);

const trivia = load('trivia_questions');
expectContent(Array.isArray(trivia) && trivia.length > 0, 'trivia_questions must be a non-empty array');
expectContent(
  Array.isArray(trivia) && trivia.every((entry: any) =>
    entry?.question &&
    Array.isArray(entry?.options) &&
    entry.options.length === 4 &&
    ['A', 'B', 'C', 'D'].includes(entry?.answer) &&
    entry.options.some((option: string) => option.startsWith(`${entry.answer})`))
  ),
  'trivia_questions contains incomplete or inconsistent entries'
);

const scramble = load('word_scramble');
expectContent(Array.isArray(scramble) && scramble.length > 0, 'word_scramble must be a non-empty array');
expectContent(
  Array.isArray(scramble) && scramble.every((entry: any) =>
    entry?.word && entry?.scrambled && entry?.hint &&
    entry.word.toLowerCase().split('').sort().join('') === entry.scrambled.toLowerCase().split('').sort().join(''))
  ,
  'word_scramble contains incomplete or mismatched entries'
);

const hangman = load('hangman_words');
expectContent(Array.isArray(hangman) && hangman.length > 0, 'hangman_words must be a non-empty array');
expectContent(
  Array.isArray(hangman) && hangman.every((entry: any) => entry?.word && entry?.category),
  'hangman_words contains incomplete entries'
);

const flags = load('country_flags');
expectContent(Array.isArray(flags) && flags.length > 0, 'country_flags must be a non-empty array');
expectContent(
  Array.isArray(flags) && flags.every((entry: any) => entry?.country && entry?.flag),
  'country_flags contains incomplete entries'
);

const economy = load('economy');
const economyKeys = ['shop', 'pets', 'fish', 'animals', 'ores', 'enemies', 'dungeons', 'treasures', 'jobs', 'challenges'];
for (const key of economyKeys) {
  expectContent(Array.isArray(economy?.[key]) && economy[key].length > 0, `economy.${key} must be a non-empty array`);
}

const itemLists = ['shop', 'pets', 'fish', 'animals', 'ores', 'treasures'];
for (const key of itemLists) {
  const entries = economy?.[key] || [];
  expectContent(
    entries.every((entry: any) => entry?.name && typeof entry.name === 'string'),
    `economy.${key} contains an entry without a name`
  );
  expectContent(
    new Set(entries.map((entry: any) => entry?.name)).size === entries.length,
    `economy.${key} contains duplicate names`
  );
}

const ids = [...(economy?.shop || []), ...(economy?.pets || [])].map((entry: any) => entry?.id);
expectContent(ids.every((id: any) => typeof id === 'string' && id.length > 0), 'economy shop/pets contains an entry without an id');
expectContent(new Set(ids).size === ids.length, 'economy shop/pets contains duplicate ids');

expectContent(
  (economy?.fish || []).every((entry: any) => typeof entry.value === 'number' && entry.value > 0),
  'economy.fish contains an invalid value'
);
expectContent(
  (economy?.animals || []).every((entry: any) => typeof entry.value === 'number' && entry.value > 0),
  'economy.animals contains an invalid value'
);
expectContent(
  (economy?.ores || []).every((entry: any) => typeof entry.value === 'number' && entry.value > 0),
  'economy.ores contains an invalid value'
);
expectContent(
  (economy?.treasures || []).every((entry: any) => typeof entry.value === 'number' && entry.value > 0),
  'economy.treasures contains an invalid value'
);
expectContent(
  (economy?.enemies || []).every((entry: any) => entry.hp > 0 && entry.reward > 0 && entry.xp > 0),
  'economy.enemies contains invalid stats'
);
expectContent(
  (economy?.dungeons || []).every((entry: any) => entry.reward > 0 && entry.xp > 0),
  'economy.dungeons contains invalid stats'
);
expectContent(
  (economy?.jobs || []).every((entry: any) => entry.min > 0 && entry.max > entry.min),
  'economy.jobs contains an invalid pay range'
);
expectContent(
  (economy?.challenges || []).every((entry: any) => typeof entry === 'string' && entry.length > 0),
  'economy.challenges contains an invalid entry'
);

if (contentProblems.length > 0) {
  console.error('\nContent problems:');
  for (const problem of contentProblems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log(`Content: ${wordle.length} wordle words, ${starters.length} chain starters, ${trivia.length} trivia questions, ${economyKeys.reduce((total, key) => total + economy[key].length, 0)} economy entries.`);
console.log('\nSmoke check passed.');

export {};
