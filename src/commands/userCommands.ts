const config = require('../config');
const userModel = require('../models/userModel');
const economy = require('../models/economyModel');
const cryptoClient = require('../services/external/cryptoClient');
const jid = require('../utils/jidHelpers');
const groupHelpers = require('../utils/groupHelpers');
const { getTierName, getLevelProgress, levelFromXp } = require('../utils/formatHelpers');
const { getTargetJid } = require('../utils/targetHelpers');
const profileCard = require('../services/media/profileCard');
const replies = require('../utils/replyHelpers');

// -------------------- profile --------------------

function formatJoinDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

async function profile(sock, msg, sender, userJid) {
  const targetJid = getTargetJid(msg, userJid);
  const user = userModel.getUser(targetJid);
  const balance = economy.get(targetJid);
  const rank = economy.getRank(targetJid);
  const { level, progress, nextLevelXp } = getLevelProgress(user.xp);
  const tier = getTierName(level);
  const maxHealth = economy.maxHealth(balance);
  const username = typeof user.username === 'string' ? user.username.trim() : '';
  const digits = String(groupHelpers.jidToNumber(targetJid) || '').replace(/\D/g, '');
  const memberCode = `ZP-${(digits.slice(-6) || '000000').padStart(6, '0')}`;

  const details = {
    name: userModel.getDisplayName(targetJid),
    handle: username ? `@${username}` : `Member ${memberCode}`,
    tier,
    level,
    progress,
    nextLevelXp,
    wallet: economy.formatAmount(balance.wallet),
    health: balance.health,
    maxHealth,
    rank,
    points: Number(user.points) || 0,
    joined: formatJoinDate(user.joinDate),
    memberCode
  };

  const avatar = await profileCard.fetchAvatarDataUri(sock, targetJid);
  let png: Buffer | null = null;

  try {
    png = await profileCard.renderProfileCardPng(details, avatar);
  } catch (err) {
    console.error('Profile card render failed:', (err as Error).message);

    if (avatar) {
      try {
        png = await profileCard.renderProfileCardPng(details, '');
      } catch (retryErr) {
        console.error('Profile card render retry failed:', (retryErr as Error).message);
      }
    }
  }

  if (!png) return replies.reply(sock, msg, sender, replies.unavailable());

  return sock.sendMessage(sender, { image: png }, { quoted: msg });
}

// -------------------- leaderboard --------------------

async function leaderboard(sock, msg, sender, userJid, args) {
  let limit = args[0] ? parseInt(args[0]) : 10;
  if (limit > 100) limit = 100;

  const users = userModel.getLeaderboard(limit);

  let text = '';

  users.forEach((user, index) => {
    const displayName = userModel.getDisplayName(user.jid);
    const points = Number(user.points) || 0;
    const level = levelFromXp(Number(user.xp) || points);
    const tier = getTierName(level);
    text += `#${index + 1}. ${displayName}\n   Lv ${level} • ${tier} • ${points} Points`;

    if (index < users.length - 1) {
      text += '\n\n';
    } else {
      text += '\n';
    }
  });

  text += `\n*Total Players:* ${userModel.getAllCount()}`;

  await sock.sendMessage(sender, { text }, { quoted: msg });
}

// -------------------- username --------------------

async function username(sock, msg, sender, userJid, args) {
  const usage = ['username <username>', 'username reset'];

  if (args.length === 0) {
    return sock.sendMessage(sender, {
      text: replies.missingInput(usage, config.prefix, {
        command: 'username',
        description: 'Set or reset your display username.'
      })
    }, { quoted: msg });
  }

  if (args[0].toLowerCase() === 'reset') {
    const user = userModel.getUser(userJid);
    delete user.username;
    userModel.saveAll();

    return sock.sendMessage(sender, {
      text: '✓ Username reset.',
      raw: true
    }, { quoted: msg });
  }

  const newUsername = args[0];

  if (newUsername.length < 3 || newUsername.length > 20) {
    return sock.sendMessage(sender, {
      text: '✗ Username must be 3-20 characters long!'
    }, { quoted: msg });
  }

  if (!/^[a-zA-Z0-9_]+$/.test(newUsername)) {
    return sock.sendMessage(sender, {
      text: '✗ Username can only contain letters, numbers, and underscores!'
    }, { quoted: msg });
  }

  const taken = Object.entries(global.userData).some(
    ([jid, u]) =>
      jid !== userJid &&
      typeof u?.username === 'string' &&
      u.username.trim().toLowerCase() === newUsername.toLowerCase()
  );

  if (taken) {
    return sock.sendMessage(sender, {
      text: '✗ Username is already taken!'
    }, { quoted: msg });
  }

  userModel.updateUser(userJid, { username: newUsername });

  await sock.sendMessage(sender, {
    text: `✓ Username updated to *${newUsername}*`,
    raw: true
  }, { quoted: msg });
}

// -------------------- crypto --------------------

const CRYPTO_DISPLAY_NAMES: Record<string, string> = {
  bitcoin: 'Bitcoin',
  ethereum: 'Ethereum',
  bnb: 'BNB',
  solana: 'Solana',
  cardano: 'Cardano',
  ripple: 'Ripple',
  dogecoin: 'Dogecoin'
};

async function crypto(sock, msg, sender, userJid, args) {
  if (args.length === 0) {
    return sock.sendMessage(sender, {
      text: replies.missingInput('crypto <coin>', config.prefix, {
        command: 'crypto',
        fields: { Supported: config.supportedCryptos.join(', ') },
        description: 'Shows the current price of a crypto coin.'
      })
    }, { quoted: msg });
  }

  const coin = args[0].toLowerCase();

  if (!config.supportedCryptos.includes(coin)) {
    return sock.sendMessage(sender, {
      text: `✗ Unsupported cryptocurrency!\n*Supported:* ${config.supportedCryptos.join(', ')}`
    }, { quoted: msg });
  }

  const result = await cryptoClient.getPrice(coin);

  if (!result.success) {
    return sock.sendMessage(sender, { text: `✗ ${result.error}` }, { quoted: msg });
  }

  const data = result.data;

  // The client guarantees usd is a number. ngn defaults to 0 when the
  // upstream payload is missing it, so the guard here is for safety only.
  const usd = typeof data.usd === 'number' ? data.usd : 0;
  const ngn = typeof data.ngn === 'number' ? data.ngn : 0;
  const changeRaw = typeof data.usd_24h_change === 'number' ? data.usd_24h_change : 0;

  const priceUSD = usd.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const priceNGN = ngn.toLocaleString('en-US', { style: 'currency', currency: 'NGN' });
  const change = changeRaw.toFixed(2);

  const text = `*Coin:* ${CRYPTO_DISPLAY_NAMES[coin] || coin}

*USD:* ${priceUSD}
*NGN:* ${priceNGN}
*24h Change:* ${change}%

*Rank:* #${data.market_cap_rank || 'N/A'}
*Updated:* ${new Date().toLocaleTimeString()}`;

  await replies.rawReply(sock, msg, sender, text);
}

// -------------------- feedback --------------------

async function feedback(sock, msg, sender, userJid, fullText) {
  if (!fullText) {
    return sock.sendMessage(sender, {
      text: replies.missingInput('feedback <message>', config.prefix, {
        command: 'feedback',
        description: 'Sends a suggestion or bug report to the owner.'
      })
    }, { quoted: msg });
  }

  if (fullText.trim().length < 5) {
    return sock.sendMessage(sender, {
      text: '✗ Feedback must be at least 5 characters long!'
    }, { quoted: msg });
  }

  let feedbackText = fullText;
  if (feedbackText.length > 500) feedbackText = feedbackText.substring(0, 500) + '...';

  const userName = userModel.getDisplayName(userJid);

  if (config.ownerNumber) {
    const ownerJid = jid.phoneToUserJid(config.ownerNumber);

    const payload = `*Name:* ${userName}
*User ID:* ${userJid}
*Chat Type:* ${jid.isGroupJid(sender) ? 'Group' : 'Private'}
*Time:* ${new Date().toLocaleString()}

*Message:*
${feedbackText}`;

    try {
      await sock.sendMessage(ownerJid, { text: payload });
    } catch (err) {
      console.error('Feedback forward failed:', (err as Error).message);
    }
  }

  await sock.sendMessage(sender, {
    text: '✓ Thank you for your feedback! It has been delivered to the developer team.',
    raw: true
  }, { quoted: msg });
}

module.exports = {
  profile,
  leaderboard,
  username,
  crypto,
  feedback
};
export {};
