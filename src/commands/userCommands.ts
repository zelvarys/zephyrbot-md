const config = require('../config');
const userModel = require('../models/userModel');
const economy = require('../models/economyModel');
const cryptoClient = require('../services/external/cryptoClient');
const jid = require('../utils/jidHelpers');
const { getTierName, getLevelProgress } = require('../utils/formatHelpers');
const replies = require('../utils/replyHelpers');

function needRegistration(sock, msg, sender, action) {
  return sock.sendMessage(sender, {
    text: `You need to register a username before ${action}. Use ${config.prefix}register <username>.`
  }, { quoted: msg });
}

// -------------------- profile --------------------

async function profile(sock, msg, sender, userJid) {
  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid;
  const targetJid = mentioned && mentioned.length ? mentioned[0] : userJid;

  if (!userModel.hasRegisteredName(userJid)) {
    return needRegistration(sock, msg, sender, 'viewing your profile');
  }

  if (!userModel.hasRegisteredName(targetJid)) {
    return sock.sendMessage(sender, {
      text: 'That user needs to register a username before their profile can be viewed.'
    }, { quoted: msg });
  }

  const user = userModel.getUser(targetJid);
  const balance = economy.get(targetJid);
  const rank = economy.getRank(targetJid);
  const tier = getTierName(user.level);
  const { progress, nextLevelXp, bar } = getLevelProgress(user.xp);
  const netWorth = balance.wallet + balance.bank;

  const text = `*BASIC INFO*

*Name:* ${user.username}
*Tier:* ${tier}
*Economy Rank:* #${rank}
*Level:* ${user.level} (${progress}% to next)
${bar}

*ECONOMY*

*Wallet:* ${economy.formatAmount(balance.wallet)}
*Bank:* ${economy.formatAmount(balance.bank)}
*Net Worth:* ${economy.formatAmount(netWorth)}

*STATISTICS*

*Games Played:* ${user.gamesPlayed}
*Games Won:* ${user.gamesWon}
*Win Rate:* ${user.gamesPlayed > 0 ? Math.round((user.gamesWon / user.gamesPlayed) * 100) : 0}%

*PROGRESS*

*XP:* ${user.xp}
*Next Level:* ${nextLevelXp} XP needed
*Joined:* ${new Date(user.joinDate).toLocaleDateString()}`;

  await sock.sendMessage(sender, { text }, { quoted: msg });
}

// -------------------- leaderboard --------------------

async function leaderboard(sock, msg, sender, userJid, args) {
  if (!userModel.hasRegisteredName(userJid)) {
    return needRegistration(sock, msg, sender, 'viewing the leaderboard');
  }

  let limit = args[0] ? parseInt(args[0]) : 10;
  if (limit > 100) limit = 100;

  const users = economy.getLeaderboard(limit);

  let text = '';

  users.forEach((user, index) => {
    const savedUsername = userModel.getUser(user.jid).username;
    text += `#${index + 1}. ${savedUsername}\n   Level ${user.level} • ${economy.formatAmount(user.netWorth)} net worth`;

    if (index < users.length - 1) {
      text += '\n\n';
    } else {
      text += '\n';
    }
  });

  text += `\n*Total Players:* ${userModel.getAllCount()}`;

  await sock.sendMessage(sender, { text }, { quoted: msg });
}

// -------------------- register --------------------

async function register(sock, msg, sender, userJid, args) {
  if (args.length === 0) {
    return sock.sendMessage(sender, {
      text: replies.missingInput('register <username>', config.prefix, {
        command: 'register',
        description: 'Creates your profile username.'
      })
    }, { quoted: msg });
  }

  const username = args[0];

  if (username.length < 3 || username.length > 20) {
    return sock.sendMessage(sender, {
      text: '✗ Username must be 3-20 characters long!'
    }, { quoted: msg });
  }

  if (!/^[a-zA-Z0-9_]+$/.test(username)) {
    return sock.sendMessage(sender, {
      text: '✗ Username can only contain letters, numbers, and underscores!'
    }, { quoted: msg });
  }

  const taken = Object.values(global.userData).some(
    (u) => u.username && u.username.toLowerCase() === username.toLowerCase()
  );

  if (taken) {
    return sock.sendMessage(sender, {
      text: '✗ Username is already taken!'
    }, { quoted: msg });
  }

  userModel.updateUser(userJid, { username });

  await sock.sendMessage(sender, {
    text: `✓ *Registered Successfully!*\n• *New Username:* ${username}`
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
  register,
  crypto,
  feedback
};
export {};
