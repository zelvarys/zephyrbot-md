const config = require('../config');
const repo = require('./jsonRepository');
const groupHelpers = require('../utils/groupHelpers');
const { levelFromXp } = require('../utils/formatHelpers');

function loadAll() {
  const data = repo.readJson(config.userProfilesPath, {});
  global.userData = data;
  return Object.keys(data).length;
}

function saveAll() {
  repo.writeJson(config.userProfilesPath, global.userData);
}

function defaultUsername(jid) {
  const digits = jid.split('@')[0].split(':')[0];
  const hash = Math.abs(
    digits.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  ) % 10000;

  return `user_${hash}`;
}

function getUser(jid) {
  if (!global.userData[jid]) {
    global.userData[jid] = {
      points: 0,
      xp: 0,
      level: 1,
      totalPoints: 0,
      joinDate: new Date().toISOString(),
      lastActive: new Date().toISOString()
    };
    saveAll();
  }

  const user = global.userData[jid];
  const level = levelFromXp(user.xp);

  if (user.level !== level) {
    user.level = level;
    saveAll();
  }

  return user;
}

function updateUser(jid, patch) {
  const user = getUser(jid);
  Object.assign(user, patch);
  user.lastActive = new Date().toISOString();
  saveAll();
}

function addPoints(jid, points) {
  const user = getUser(jid);
  const oldLevel = levelFromXp(user.xp);

  user.points += points;
  user.xp += points;
  user.totalPoints += points;
  user.level = levelFromXp(user.xp);

  saveAll();

  return {
    oldLevel,
    newLevel: user.level,
    leveledUp: user.level > oldLevel
  };
}

function addXp(jid, xp) {
  const user = getUser(jid);
  const amount = Math.max(0, Math.floor(Number(xp) || 0));
  const oldLevel = levelFromXp(user.xp);

  user.xp += amount;
  user.level = levelFromXp(user.xp);

  saveAll();

  return {
    oldLevel,
    newLevel: user.level,
    leveledUp: user.level > oldLevel
  };
}

function pointsOf(data) {
  const points = Number(data && data.points);
  if (Number.isFinite(points)) return points;
  return Number(data && data.totalPoints) || Number(data && data.xp) || 0;
}

function getLeaderboard(limit = 10) {
  return Object.entries(global.userData)
    .map(([jid, data]) => ({ jid, ...data }))
    .sort((a, b) => pointsOf(b) - pointsOf(a))
    .slice(0, limit);
}

function getUserRank(jid) {
  const sorted = Object.entries(global.userData)
    .sort((a, b) => pointsOf(b[1]) - pointsOf(a[1]));

  const index = sorted.findIndex(([id]) => id === jid);
  return index >= 0 ? index + 1 : sorted.length + 1;
}

function getDisplayName(jid) {
  const user = global.userData && global.userData[jid];
  if (user && typeof user.username === 'string' && user.username.trim()) {
    return user.username.trim();
  }

  const whatsappName = groupHelpers.contactNameFor({ id: jid });
  if (whatsappName) return whatsappName;

  return defaultUsername(jid);
}

function getAllCount() {
  return Object.keys(global.userData).length;
}

module.exports = {
  loadAll,
  saveAll,
  getUser,
  updateUser,
  addPoints,
  addXp,
  getLeaderboard,
  getUserRank,
  getDisplayName,
  getAllCount
};
