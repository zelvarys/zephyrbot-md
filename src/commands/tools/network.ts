import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const { getJson } = require('../../services/external/httpClient');
const weatherClient = require('../../services/external/weatherClient');

interface IpData {
  ip?: string;
  city?: string;
  region?: string;
  country_name?: string;
  country_code?: string;
  org?: string;
  isp?: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
  error?: boolean;
  reason?: string;
}

let periodicTableCache: { columns: string[]; rows: any[][] } | null = null;

async function loadPeriodicTable(): Promise<{ columns: string[]; rows: any[][] } | null> {
  if (periodicTableCache) return periodicTableCache;

  const response = await getJson('https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON');
  if (!response.success || !response.data?.Table) return null;

  const columns: string[] = response.data.Table.Columns?.Column || [];
  const rows: any[][] = (response.data.Table.Row || []).map((row: any) => row.Cell || []);

  if (columns.length === 0 || rows.length === 0) return null;

  periodicTableCache = { columns, rows };
  return periodicTableCache;
}

function findColumn(columns: string[], name: string): number {
  return columns.findIndex((column) => column.toLowerCase() === name.toLowerCase());
}

function cell(row: any[], index: number): string {
  if (index < 0 || index >= row.length) return 'N/A';
  const value = String(row[index] ?? '').trim();
  return value || 'N/A';
}

const ipCommand: CommandDefinition = {
  name: 'ip',
  category: 'Tools',
  description: 'Look up IP address information',
  usage: 'ip [address]',
  order: 16,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const query = (fullText || '').trim();
    const url = query
      ? `https://ipapi.co/${encodeURIComponent(query)}/json/`
      : 'https://ipapi.co/json/';

    const response = await getJson(url);

    if (!response.success || !response.data || response.data.error) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    const data = response.data as IpData;
    const lines = [
      `*IP:* ${data.ip || 'N/A'}`,
      `*City:* ${data.city || 'N/A'}`,
      `*Region:* ${data.region || 'N/A'}`,
      `*Country:* ${data.country_name || 'N/A'} (${data.country_code || 'N/A'})`,
      `*Network:* ${data.org || data.isp || 'N/A'}`,
      `*Timezone:* ${data.timezone || 'N/A'}`
    ];

    if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
      lines.push(`*Coordinates:* ${data.latitude}, ${data.longitude}`);
    }

    return replies.reply(sock, msg, sender, `*IP LOOKUP*\n${lines.join('\n')}`);
  }
};

const locationCommand: CommandDefinition = {
  name: 'location',
  category: 'Tools',
  description: 'Look up the coordinates of a place',
  usage: 'location <place>',
  order: 17,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const query = (fullText || '').trim();

    if (!query) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('location <place>', config.prefix)
      );
    }

    const place = await weatherClient.geocode(query);

    if (!place) {
      return replies.reply(sock, msg, sender, replies.invalidInput('I could not find that place.'));
    }

    const mapUrl = `https://www.google.com/maps?q=${place.latitude},${place.longitude}`;
    const lines = [
      `*Place:* ${place.name}`,
      `*Region:* ${place.admin1 || 'N/A'}`,
      `*Country:* ${place.country || 'N/A'}`,
      `*Coordinates:* ${place.latitude}, ${place.longitude}`,
      `*Map:* ${mapUrl}`
    ];

    return replies.reply(sock, msg, sender, `*LOCATION*\n${lines.join('\n')}`);
  }
};

const elementCommand: CommandDefinition = {
  name: 'element',
  category: 'Tools',
  description: 'Look up a chemical element',
  usage: 'element <name|symbol|number>',
  order: 18,
  handler: async ({ sock, msg, sender, fullText }: CommandContext) => {
    const query = (fullText || '').trim().toLowerCase();

    if (!query) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('element <name|symbol|number>', config.prefix)
      );
    }

    const table = await loadPeriodicTable();

    if (!table) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    const symbolIndex = findColumn(table.columns, 'Symbol');
    const nameIndex = findColumn(table.columns, 'Name');
    const numberIndex = findColumn(table.columns, 'AtomicNumber');

    const row = table.rows.find((candidate) => {
      const symbol = String(candidate[symbolIndex] || '').toLowerCase();
      const name = String(candidate[nameIndex] || '').toLowerCase();
      const number = String(candidate[numberIndex] || '').toLowerCase();
      return symbol === query || name === query || number === query;
    });

    if (!row) {
      return replies.reply(sock, msg, sender, replies.invalidInput('I could not find that element.'));
    }

    const lines = [
      `*Name:* ${cell(row, nameIndex)}`,
      `*Symbol:* ${cell(row, symbolIndex)}`,
      `*Atomic Number:* ${cell(row, numberIndex)}`,
      `*Atomic Weight:* ${cell(row, findColumn(table.columns, 'AtomicWeight'))}`,
      `*Category:* ${cell(row, findColumn(table.columns, 'GroupBlock'))}`,
      `*Standard State:* ${cell(row, findColumn(table.columns, 'StandardState'))}`,
      `*Melting Point:* ${cell(row, findColumn(table.columns, 'MeltingPoint'))}`,
      `*Boiling Point:* ${cell(row, findColumn(table.columns, 'BoilingPoint'))}`,
      `*Density:* ${cell(row, findColumn(table.columns, 'Density'))}`,
      `*Electron Configuration:* ${cell(row, findColumn(table.columns, 'ElectronConfiguration'))}`,
      `*Electronegativity:* ${cell(row, findColumn(table.columns, 'Electronegativity'))}`,
      `*Discovered:* ${cell(row, findColumn(table.columns, 'YearDiscovered'))}`
    ];

    return replies.reply(sock, msg, sender, `*ELEMENT*\n${lines.join('\n')}`);
  }
};

module.exports = [ipCommand, locationCommand, elementCommand];
