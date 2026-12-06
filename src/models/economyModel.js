const userModel = require('./userModel');

function ensure(user) {
  if (typeof user.wallet !== 'number') user.wallet = 100;
  if (typeof user.bank !== 'number') user.bank = 0;
  if (!user.inventory || typeof user.inventory !== 'object') user.inventory = {};
  if (!user.pets || typeof user.pets !== 'object') user.pets = {};
  if (!user.cooldowns || typeof user.cooldowns !== 'object') user.cooldowns = {};
  if (typeof user.lastDaily !== 'number') user.lastDaily = 0;
  if (typeof user.lastWeekly !== 'number') user.lastWeekly = 0;
  if (typeof user.lastChallenge !== 'number') user.lastChallenge = 0;
  if (typeof user.dailyStreak !== 'number') user.dailyStreak = 0;
  if (typeof user.claimedLevel !== 'number') user.claimedLevel = 1;
  return user;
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

function deposit(jid, amount) {
  const user = get(jid);
  const value = Math.max(0, Math.floor(Number(amount) || 0));

  if (user.wallet < value) return false;

  user.wallet -= value;
  user.bank += value;
  userModel.saveAll();
  return true;
}

function withdraw(jid, amount) {
  const user = get(jid);
  const value = Math.max(0, Math.floor(Number(amount) || 0));

  if (user.bank < value) return false;

  user.bank -= value;
  user.wallet += value;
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
  return Math.floor(Number(amount) || 0).toLocaleString('en-US');
}

function total(jid) {
  const user = get(jid);
  return user.wallet + user.bank;
}


function balanceOf(data) {
  const wallet = typeof data.wallet === 'number' ? data.wallet : 100;
  const bank = typeof data.bank === 'number' ? data.bank : 0;
  return wallet + bank;
}

function getLeaderboard(limit = 10) {
  return Object.entries(global.userData || {})
    .map(([jid, data]) => ({
      jid,
      username: data.username || jid.split('@')[0],
      wallet: typeof data.wallet === 'number' ? data.wallet : 100,
      bank: typeof data.bank === 'number' ? data.bank : 0,
      level: Number(data.level) || 1,
      netWorth: balanceOf(data)
    }))
    .sort((a, b) => b.netWorth - a.netWorth)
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
  get,
  update,
  add,
  spend,
  deposit,
  withdraw,
  addItem,
  removeItem,
  itemCount,
  addPet,
  removePet,
  cooldownRemaining,
  setCooldown,
  clearCooldown,
  formatAmount,
  total,
  getLeaderboard,
  getRank,
  parseAmount,
  formatDuration
};
