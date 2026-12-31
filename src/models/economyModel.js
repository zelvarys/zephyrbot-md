const userModel = require('./userModel');

function migrateLegacy(user) {
  let changed = false;

  if (typeof user.wallet !== 'number') {
    user.wallet = 100;
    changed = true;
  }

  if ('bank' in user) {
    if (typeof user.bank === 'number' && user.bank > 0) user.wallet += user.bank;
    delete user.bank;
    changed = true;
  }

  if ('lastWeekly' in user) {
    delete user.lastWeekly;
    changed = true;
  }

  if (typeof user.health !== 'number' || !Number.isFinite(user.health)) {
    user.health = maxHealth(user);
    changed = true;
  }

  return changed;
}

function maxHealth(user) {
  const level = Math.max(1, Math.floor(Number(user && user.level) || 1));
  return 100 + (level - 1) * 10;
}

function ensure(user) {
  migrateLegacy(user);
  const max = maxHealth(user);
  if (typeof user.health !== 'number' || !Number.isFinite(user.health)) user.health = max;
  if (user.health > max) user.health = max;
  if (user.health < 0) user.health = 0;
  if (!user.inventory || typeof user.inventory !== 'object') user.inventory = {};
  if (!user.pets || typeof user.pets !== 'object') user.pets = {};
  if (!user.cooldowns || typeof user.cooldowns !== 'object') user.cooldowns = {};
  if (typeof user.lastDaily !== 'number') user.lastDaily = 0;
  if (typeof user.lastChallenge !== 'number') user.lastChallenge = 0;
  if (typeof user.dailyStreak !== 'number') user.dailyStreak = 0;
  if (typeof user.claimedLevel !== 'number') user.claimedLevel = 1;
  return user;
}

function migrate() {
  let changed = false;

  for (const user of Object.values(global.userData || {})) {
    if (migrateLegacy(user)) changed = true;
  }

  if (changed) userModel.saveAll();
}

function get(jid) {
  const user = ensure(userModel.getUser(jid));
  userModel.saveAll();
  return user;
}

function update(jid, patch) {
  const user = get(jid);
  Object.assign(user, patch);
  user.lastActive = new Date().toISOString();
  userModel.saveAll();
  return user;
}

function add(jid, amount) {
  const user = get(jid);
  const value = Math.max(0, Math.floor(Number(amount) || 0));
  user.wallet += value;
  userModel.saveAll();
  return user.wallet;
}

function spend(jid, amount) {
  const user = get(jid);
  const value = Math.max(0, Math.floor(Number(amount) || 0));

  if (user.wallet < value) return false;

  user.wallet -= value;
  userModel.saveAll();
  return true;
}

function addItem(jid, itemId, quantity = 1) {
  const user = get(jid);
  const id = String(itemId);
  user.inventory[id] = (user.inventory[id] || 0) + Math.max(1, Math.floor(quantity));
  userModel.saveAll();
  return user.inventory[id];
}

function removeItem(jid, itemId, quantity = 1) {
  const user = get(jid);
  const id = String(itemId);
  const current = user.inventory[id] || 0;
  const count = Math.max(1, Math.floor(quantity));

  if (current < count) return false;

  user.inventory[id] = current - count;
  if (user.inventory[id] <= 0) delete user.inventory[id];
  userModel.saveAll();
  return true;
}

function itemCount(jid, itemId) {
  return get(jid).inventory[String(itemId)] || 0;
}

function addPet(jid, petId) {
  const user = get(jid);
  const id = String(petId);

  if (!user.pets[id]) {
    user.pets[id] = { level: 1, lastFed: 0, acquiredAt: Date.now() };
  } else {
    user.pets[id].level += 1;
  }

  userModel.saveAll();
  return user.pets[id];
}

function removePet(jid, petId) {
  const user = get(jid);
  const id = String(petId);

  if (!user.pets[id]) return null;

  const pet = user.pets[id];
  delete user.pets[id];
  userModel.saveAll();
  return pet;
}

function cooldownRemaining(jid, key) {
  const user = get(jid);
  const until = Number(user.cooldowns[key] || 0);
  return Math.max(0, until - Date.now());
}

function setCooldown(jid, key, milliseconds) {
  const user = get(jid);
  user.cooldowns[key] = Date.now() + Math.max(0, milliseconds);
  userModel.saveAll();
}

function clearCooldown(jid, key) {
  const user = get(jid);
  delete user.cooldowns[key];
  userModel.saveAll();
}

function formatAmount(amount) {
  return `${Math.floor(Number(amount) || 0)}g`;
}

function balanceOf(data) {
  return typeof data.wallet === 'number' ? data.wallet : 100;
}

function getLeaderboard(limit = 10) {
  return Object.entries(global.userData || {})
    .map(([jid, data]) => ({
      jid,
      username: userModel.getDisplayName(jid),
      wallet: balanceOf(data),
      level: Number(data.level) || 1
    }))
    .sort((a, b) => b.wallet - a.wallet)
    .slice(0, limit);
}

function getRank(jid) {
  const sorted = Object.entries(global.userData || {})
    .sort((a, b) => balanceOf(b[1]) - balanceOf(a[1]));

  const index = sorted.findIndex(([id]) => id === jid);
  return index >= 0 ? index + 1 : sorted.length + 1;
}

function parseAmount(value, user, allowAll = true) {
  const text = String(value || '').toLowerCase().trim();

  if (allowAll && (text === 'all' || text === 'max')) {
    return Math.max(0, user.wallet);
  }

  const amount = Math.floor(Number(text));
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

function formatDuration(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  const parts = [];

  if (hours) parts.push(`${hours}h`);
  if (hours || minutes) parts.push(`${minutes}m`);
  parts.push(`${remaining}s`);

  return parts.join(' ');
}

module.exports = {
  migrate,
  get,
  update,
  add,
  spend,
  addItem,
  removeItem,
  itemCount,
  addPet,
  removePet,
  cooldownRemaining,
  setCooldown,
  clearCooldown,
  formatAmount,
  maxHealth,
  getLeaderboard,
  getRank,
  parseAmount,
  formatDuration
};
