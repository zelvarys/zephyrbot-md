const fs = require('fs');
const path = require('path');
const documents = require('../documents/documentBuilder');

const CARD_WIDTH = 1080;
const BODY_START_Y = 212;
const FOOTER_HEIGHT = 148;
const SHOP_ROW_HEIGHT = 82;
const SHOP_ROW_STEP = 92;
const SHOP_CATEGORY_HEIGHT = 48;
const SHOP_CATEGORY_GAP = 10;
const INVENTORY_ROW_HEIGHT = 76;
const INVENTORY_ROW_STEP = 88;
const INVENTORY_COLUMN_GAP = 24;
const INVENTORY_CONTENT_WIDTH = 924;

const templatePaths = {
  shop: path.join(__dirname, '../../../assets/shop_card.svg'),
  inventory: path.join(__dirname, '../../../assets/inventory_card.svg')
};
const templateCache = {};

function loadTemplate(kind) {
  if (!templateCache[kind]) templateCache[kind] = fs.readFileSync(templatePaths[kind], 'utf8');
  return templateCache[kind];
}

function escapeXml(value) {
  return documents.escapeXml(value);
}

function cleanText(value, fallback = '') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function truncate(value, max) {
  const chars = [...value];
  if (chars.length <= max) return value;
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function renderTemplate(kind, values) {
  return loadTemplate(kind).replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
}

function shopSummary(categories) {
  const categoryCount = categories.length;
  const itemCount = categories.reduce((total, category) => total + category.items.length, 0);
  return `${itemCount} ${itemCount === 1 ? 'ITEM' : 'ITEMS'}  •  ${categoryCount} ${categoryCount === 1 ? 'CATEGORY' : 'CATEGORIES'}`;
}

function buildShopBody(categories) {
  let y = BODY_START_Y;
  let body = '';
  let lastBottom = y;

  for (const category of categories) {
    const name = cleanText(category.name, 'Items');
    body += `<text x="78" y="${y + 26}" font-size="16" font-weight="700" letter-spacing="4" fill="#FBBF24">${escapeXml(name.toUpperCase())}</text>`;
    body += `<text x="1002" y="${y + 26}" text-anchor="end" font-size="13" font-weight="700" letter-spacing="2" fill="#A79B7C">${category.items.length} ${category.items.length === 1 ? 'ITEM' : 'ITEMS'}</text>`;
    body += `<path d="M 78 ${y + 38} H 1002" stroke="#FFFFFF" stroke-opacity="0.07"/>`;
    y += SHOP_CATEGORY_HEIGHT;

    for (const item of category.items) {
      const rowY = y;
      const nameText = truncate(cleanText(item.name, 'Item'), 36);
      const description = truncate(cleanText(item.description), 78);
      const price = cleanText(item.price, '0g');

      body += '<g>';
      body += `<rect x="78" y="${rowY}" width="924" height="${SHOP_ROW_HEIGHT}" rx="20" fill="#FFFFFF" fill-opacity="0.035" stroke="#FFFFFF" stroke-opacity="0.07"/>`;
      body += `<circle cx="122" cy="${rowY + 41}" r="22" fill="#FBBF24" fill-opacity="0.14" stroke="#FBBF24" stroke-opacity="0.35"/>`;
      body += `<text x="122" y="${rowY + 49}" text-anchor="middle" font-size="21" font-weight="700" fill="#FBBF24">${Number(item.number) || ''}</text>`;
      body += `<text x="164" y="${rowY + 35}" font-size="24" font-weight="700" fill="#F8FAFF">${escapeXml(nameText)}</text>`;
      body += `<text x="164" y="${rowY + 61}" font-size="15" fill="#A79B7C">${escapeXml(description)}</text>`;
      body += `<rect x="826" y="${rowY + 20}" width="152" height="42" rx="21" fill="#FBBF24" fill-opacity="0.10" stroke="#FBBF24" stroke-opacity="0.35"/>`;
      body += `<text x="902" y="${rowY + 48}" text-anchor="middle" font-size="22" font-weight="700" fill="#FBBF24">${escapeXml(price)}</text>`;
      body += '</g>';

      y += SHOP_ROW_STEP;
      lastBottom = rowY + SHOP_ROW_HEIGHT;
    }

    y += SHOP_CATEGORY_GAP;
  }

  return { body, bottom: Math.max(BODY_START_Y, lastBottom) };
}

function buildShopCard(stats) {
  const categories = Array.isArray(stats.categories) ? stats.categories : [];
  const { body, bottom } = buildShopBody(categories);
  const footerY = bottom + 40;
  const height = footerY + FOOTER_HEIGHT;
  const owner = truncate(cleanText(stats.owner, 'Adventurer'), 18);
  const prefix = cleanText(stats.prefix, '/');

  const values = {
    HEIGHT: String(height),
    PANEL_HEIGHT: String(height - 48),
    INNER_HEIGHT: String(height - 84),
    FOOTER_Y: String(footerY),
    OWNER: escapeXml(owner),
    ITEM_SUMMARY: escapeXml(shopSummary(categories)),
    WALLET: escapeXml(cleanText(stats.wallet, '0g')),
    BODY: body,
    HINT_TITLE: escapeXml('Reply with an item number to buy'),
    HINT_SUBTITLE: escapeXml(`or use ${prefix}buy <item> [quantity]`)
  };

  return { svg: renderTemplate('shop', values), height };
}

function inventorySummary(items) {
  if (!items.length) return 'NO ITEMS';
  const totalCount = items.reduce((total, item) => total + (Number(item.count) || 0), 0);
  return `${items.length} ${items.length === 1 ? 'TYPE' : 'TYPES'}  •  ${totalCount} ${totalCount === 1 ? 'ITEM' : 'ITEMS'}`;
}

function inventoryTotalValue(items) {
  return items.reduce((total, item) => {
    const count = Math.max(0, Number(item.count) || 0);
    const sell = Math.max(0, Number(item.sell) || 0);
    return total + count * sell;
  }, 0);
}

function inventoryRow(item, x, y, width) {
  const rowHeight = INVENTORY_ROW_HEIGHT;
  const maxNameChars = width < 600 ? 22 : 42;
  const name = truncate(cleanText(item.name, 'Item'), maxNameChars);
  const count = Math.max(0, Math.floor(Number(item.count) || 0));
  const sell = Math.max(0, Math.floor(Number(item.sell) || 0));

  return [
    '<g>',
    `<rect x="${x}" y="${y}" width="${width}" height="${rowHeight}" rx="20" fill="#FFFFFF" fill-opacity="0.035" stroke="#FFFFFF" stroke-opacity="0.07"/>`,
    `<circle cx="${x + 38}" cy="${y + 38}" r="22" fill="#34D399" fill-opacity="0.14" stroke="#34D399" stroke-opacity="0.35"/>`,
    `<text x="${x + 38}" y="${y + 46}" text-anchor="middle" font-size="21" font-weight="700" fill="#34D399">${Number(item.number) || ''}</text>`,
    `<text x="${x + 72}" y="${y + 33}" font-size="21" font-weight="700" fill="#F8FAFF">${escapeXml(name)}</text>`,
    `<text x="${x + width - 24}" y="${y + 33}" text-anchor="end" font-size="21" font-weight="700" fill="#34D399">×${count}</text>`,
    `<text x="${x + width - 24}" y="${y + 58}" text-anchor="end" font-size="14" font-weight="600" fill="#8AAFAC">${sell}g each</text>`,
    '</g>'
  ].join('');
}

function buildInventoryBody(items) {
  if (!items.length) {
    const body = [
      '<rect x="78" y="232" width="924" height="320" rx="32" fill="#FFFFFF" fill-opacity="0.03" stroke="#FFFFFF" stroke-opacity="0.07"/>',
      '<circle cx="540" cy="340" r="54" fill="#34D399" fill-opacity="0.1" stroke="#34D399" stroke-opacity="0.3"/>',
      '<g transform="translate(540 340)" fill="none" stroke="#34D399" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">',
      '<rect x="-19" y="-12" width="38" height="32" rx="9"/>',
      '<path d="M -10 -12 V -18 A 10 10 0 0 1 10 -18 V -12"/>',
      '<path d="M -19 4 H 19"/>',
      '<path d="M -6 4 V 20"/>',
      '</g>',
      '<text x="540" y="438" text-anchor="middle" font-size="28" font-weight="700" fill="#F8FAFF">Your bag is empty</text>',
      '<text x="540" y="474" text-anchor="middle" font-size="16" fill="#8AAFAC">Visit the shop to pick up supplies for your next adventure.</text>'
    ].join('');
    return { body, bottom: 552 };
  }

  const twoColumns = items.length > 6;
  const columns = twoColumns ? 2 : 1;
  const columnWidth = twoColumns
    ? Math.floor((INVENTORY_CONTENT_WIDTH - INVENTORY_COLUMN_GAP) / 2)
    : INVENTORY_CONTENT_WIDTH;
  const perColumn = twoColumns ? Math.ceil(items.length / 2) : items.length;
  const rows = Math.ceil(items.length / columns);
  let body = '';

  items.forEach((item, index) => {
    const column = twoColumns && index >= perColumn ? 1 : 0;
    const rowIndex = column === 0 ? index : index - perColumn;
    const x = 78 + column * (columnWidth + INVENTORY_COLUMN_GAP);
    const y = BODY_START_Y + rowIndex * INVENTORY_ROW_STEP;
    body += inventoryRow(item, x, y, columnWidth);
  });

  return {
    body,
    bottom: BODY_START_Y + Math.max(1, rows) * INVENTORY_ROW_STEP - (INVENTORY_ROW_STEP - INVENTORY_ROW_HEIGHT)
  };
}

function buildInventoryCard(stats) {
  const items = Array.isArray(stats.items) ? stats.items : [];
  const { body, bottom } = buildInventoryBody(items);
  const footerY = bottom + 40;
  const height = footerY + FOOTER_HEIGHT;
  const owner = truncate(cleanText(stats.owner, 'Adventurer'), 18);
  const prefix = cleanText(stats.prefix, '/');
  const hasItems = items.length > 0;

  const values = {
    HEIGHT: String(height),
    PANEL_HEIGHT: String(height - 48),
    INNER_HEIGHT: String(height - 84),
    FOOTER_Y: String(footerY),
    OWNER: escapeXml(owner),
    ITEM_SUMMARY: escapeXml(inventorySummary(items)),
    TOTAL_VALUE: escapeXml(`${Math.floor(inventoryTotalValue(items))}g`),
    BODY: body,
    HINT_TITLE: escapeXml(
      hasItems ? 'Reply with an item number to sell' : `Use ${prefix}shop to browse the market`
    ),
    HINT_SUBTITLE: escapeXml(
      hasItems ? `or use ${prefix}sell <item> [quantity]` : 'Your purchased items will appear here.'
    )
  };

  return { svg: renderTemplate('inventory', values), height };
}

function buildShopCardSvg(stats) {
  return buildShopCard(stats).svg;
}

function buildInventoryCardSvg(stats) {
  return buildInventoryCard(stats).svg;
}

async function renderShopCardPng(stats) {
  const { svg, height } = buildShopCard(stats);
  return documents.svgToPng(svg, CARD_WIDTH, height);
}

async function renderInventoryCardPng(stats) {
  const { svg, height } = buildInventoryCard(stats);
  return documents.svgToPng(svg, CARD_WIDTH, height);
}

module.exports = {
  CARD_WIDTH,
  buildInventoryCardSvg,
  buildShopCardSvg,
  renderInventoryCardPng,
  renderShopCardPng
};
