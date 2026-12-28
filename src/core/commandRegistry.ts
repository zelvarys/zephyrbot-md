const fs = require('fs');
const path = require('path');
const MENU_ORDER = require('../config/menuOrder');

// Discovers command modules under src/commands. A command module exports a
// single object with a name, a handler, and optional metadata. Files that do
// not match that shape are ignored so helper modules can live beside commands.

const CATEGORY_ORDER = [
  'Admin',
  'AI',
  'Bot',
  'Downloader',
  'Adventure',
  'Fun',
  'Games',
  'General',
  'IMAGE-FX',
  'Search',
  'Tools'
];

const commands = new Map<string, any>();
const aliases = new Map<string, string>();
const problems: string[] = [];
const loadedFiles: string[] = [];

let loaded = false;

function normalizeName(value) {
  return String(value || '').trim().toLowerCase();
}

function relativePath(file) {
  return path.relative(path.join(__dirname, '..', '..'), file);
}

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(fullPath, files);
      continue;
    }

    if (entry.isFile() && isCommandFile(entry.name)) {
      files.push(fullPath);
    }
  }

  return files;
}

function isCommandFile(name) {
  if (name.startsWith('_')) return false;
  if (name.endsWith('.d.ts')) return false;
  return name.endsWith('.js') || name.endsWith('.ts');
}

function register(definition, file) {
  const name = normalizeName(definition.name);

  if (!name) {
    problems.push(`Missing command name in ${relativePath(file)}`);
    return;
  }

  if (commands.has(name) || aliases.has(name)) {
    problems.push(`Duplicate command "${name}" in ${relativePath(file)}`);
    return;
  }

  const category = CATEGORY_ORDER.includes(definition.category)
    ? definition.category
    : 'General';

  const command = {
    name,
    aliases: [],
    category,
    description: definition.description || '',
    usage: definition.usage || name,
    order: Number.isFinite(definition.order) ? definition.order : 999,
    ownerOnly: definition.ownerOnly === true,
    sudoAllowed: definition.sudoAllowed === true,
    adminOnly: definition.adminOnly === true,
    botAdmin: definition.botAdmin === true,
    groupOnly: definition.groupOnly === true,
    groupCreatorOnly: definition.groupCreatorOnly === true,
    cooldown: Number.isFinite(definition.cooldown) ? definition.cooldown : null,
    handler: definition.handler,
    file
  };

  commands.set(name, command);

  for (const rawAlias of definition.aliases || []) {
    const alias = normalizeName(rawAlias);

    if (!alias || alias === name) continue;

    if (commands.has(alias) || aliases.has(alias)) {
      problems.push(`Duplicate alias "${alias}" in ${relativePath(file)}`);
      continue;
    }

    aliases.set(alias, name);
    command.aliases.push(alias);
  }
}

function loadAll() {
  if (loaded) return;

  loaded = true;
  const root = path.join(__dirname, '..', 'commands');

  for (const file of walk(root)) {
    let definition;

    try {
      definition = require(file);
    } catch (err) {
      problems.push(`Failed to load ${relativePath(file)}: ${(err as Error).message}`);
      continue;
    }

    if (!definition || typeof definition !== 'object') continue;

    const definitions = Array.isArray(definition) ? definition : [definition];
    let registeredAny = false;

    for (const item of definitions) {
      if (!item || typeof item !== 'object') continue;
      if (!item.name || typeof item.handler !== 'function') continue;

      register(item, file);
      registeredAny = true;
    }

    if (registeredAny) loadedFiles.push(file);
  }
}

function reload() {
  for (const file of loadedFiles) {
    try {
      delete require.cache[require.resolve(file)];
    } catch (err) {
      // File may have been removed; nothing to clear.
    }
  }

  commands.clear();
  aliases.clear();
  problems.length = 0;
  loadedFiles.length = 0;
  loaded = false;

  loadAll();
}

function get(name) {
  const key = normalizeName(name);
  if (!key) return null;

  if (commands.has(key)) return commands.get(key);

  const target = aliases.get(key);
  return target ? commands.get(target) : null;
}

function menuOrder(command) {
  const planned = MENU_ORDER[command.name];
  if (Number.isFinite(planned)) return planned;
  return 1000 + (Number.isFinite(command.order) ? command.order : 999);
}

function compareCommands(a, b) {
  const categoryA = CATEGORY_ORDER.indexOf(a.category);
  const categoryB = CATEGORY_ORDER.indexOf(b.category);

  if (categoryA !== categoryB) return categoryA - categoryB;

  const orderA = menuOrder(a);
  const orderB = menuOrder(b);
  if (orderA !== orderB) return orderA - orderB;

  return a.name.localeCompare(b.name);
}

function all() {
  return [...commands.values()].sort(compareCommands);
}

function menuCategories() {
  const grouped = new Map();

  for (const command of all()) {
    if (!grouped.has(command.category)) grouped.set(command.category, []);
    grouped.get(command.category).push(command);
  }

  return CATEGORY_ORDER
    .filter((category) => grouped.has(category))
    .map((category) => ({ category, commands: grouped.get(category) }));
}

function getCommandNames() {
  return [...commands.keys()];
}

function getProblems() {
  return [...problems];
}

module.exports = {
  CATEGORY_ORDER,
  loadAll,
  reload,
  get,
  all,
  menuCategories,
  getCommandNames,
  getProblems
};

export {};
