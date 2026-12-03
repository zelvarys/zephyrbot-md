const fs = require('fs');
const os = require('os');
const config = require('../config');
const registry = require('../core/commandRegistry');

const DEVELOPERS = ['Zelvarys', 'Resolute'];

function toGigabytes(bytes) {
  return (bytes / (1024 ** 3)).toFixed(1);
}

function formatStorage() {
  try {
    const stats = fs.statfsSync(process.cwd());
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bfree;
    const used = total - free;
    return `${toGigabytes(used)}/${toGigabytes(total)} GB`;
  } catch (err) {
    return 'unavailable';
  }
}

function formatUptimeDetailed(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (days > 0 || hours > 0) parts.push(`${hours}h`);
  if (days > 0 || hours > 0 || minutes > 0) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);

  return parts.join(' ');
}

function getUptime() {
  const bot = global.botInstance;

  if (bot && bot.stats && bot.stats.startTime) {
    return formatUptimeDetailed(Date.now() - new Date(bot.stats.startTime).getTime());
  }

  return formatUptimeDetailed(process.uptime() * 1000);
}

function getHost() {
  if (config.botHost) return config.botHost;

  const termuxPrefix = process.env.PREFIX || '';
  if (termuxPrefix.includes('com.termux')) return 'Termux';

  return os.hostname() || 'Termux';
}

function buildSection(title, lines) {
  return [
    `╔═══〔 ✰ *${title}* ✰ 〕═══❒`,
    '║╭───────────────◆',
    ...lines,
    '║╰───────────────◆',
    '╚══════════════════❒'
  ].join('\n');
}

function buildHeader(commandCount) {
  return buildSection(`${config.botName} MD`, [
    `║│ ✰ *HOST:* ${getHost()}`,
    `║│ ✰ *MODE:* ${String(global.botMode || 'public').toUpperCase()}`,
    `║│ ✰ *PREFIX:* ${config.prefix}`,
    `║│ ✰ *COMMANDS:* ${commandCount}`,
    `║│ ✰ *UPTIME:* ${getUptime()}`,
    `║│ ✰ *STORAGE:* ${formatStorage()}`
  ]);
}

function buildCategorySection(category, commands) {
  const lines = commands.map(
    (command) => `║│ ✰ ${config.prefix}${command.name}`
  );

  return buildSection(category.toUpperCase(), lines);
}

function buildDevelopersSection() {
  const lines = DEVELOPERS.map((name) => `║│ ✰ ${name}`);
  return buildSection('DEVELOPERS', lines);
}

function buildMenu() {
  registry.loadAll();

  const commands = registry.all();
  const sections = [buildHeader(commands.length)];

  for (const entry of registry.menuCategories()) {
    if (entry.category === 'Developers') continue;
    sections.push(buildCategorySection(entry.category, entry.commands));
  }

  sections.push(buildDevelopersSection());

  return sections.join('\n\n');
}

module.exports = {
  buildMenu,
  getHost,
  getUptime,
  formatStorage
};
