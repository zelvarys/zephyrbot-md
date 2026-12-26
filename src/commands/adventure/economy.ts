import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const groupHelpers = require('../../utils/groupHelpers');
const economy = require('../../models/economyModel');
const userModel = require('../../models/userModel');
const { getTierName, getLevelProgress, levelFromXp } = require('../../utils/formatHelpers');
const content = require('../../../content/economy.json');

const SHOP: any[] = content.shop || [];
const PETS: any[] = content.pets || [];
const FISH: any[] = content.fish || [];
const ANIMALS: any[] = content.animals || [];
const ORES: any[] = content.ores || [];
const ENEMIES: any[] = content.enemies || [];
const DUNGEONS: any[] = content.dungeons || [];
const TREASURES: any[] = content.treasures || [];
const JOBS: any[] = content.jobs || [];
const CHALLENGES: string[] = content.challenges || [];

function missing(ctx: CommandContext, usage: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function targetFromArgs(ctx: CommandContext, index = 0): string | null {
  return groupHelpers.resolveTargetJid(ctx.msg, ctx.args[index]);
}

function cooldown(ctx: CommandContext, key: string, milliseconds: number): boolean {
  const remaining = economy.cooldownRemaining(ctx.userJid, key);

  if (remaining > 0) {
    replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `⏳ You can use that again in ${economy.formatDuration(remaining)}.`
    );
    return true;
  }

  economy.setCooldown(ctx.userJid, key, milliseconds);
  return false;
}

function requireBet(ctx: CommandContext, usage: string, index = 0): number | null {
  const user = economy.get(ctx.userJid);
  const amount = economy.parseAmount(ctx.args[index], user);

  if (!amount) {
    missing(ctx, usage);
    return null;
  }

  if (amount > user.wallet) {
    replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `❌ You only have ${economy.formatAmount(user.wallet)} in your wallet.`
    );
    return null;
  }

  return amount;
}

function catalog(): Map<string, { name: string; sell: number }> {
  const map = new Map<string, { name: string; sell: number }>();

  for (const item of SHOP) map.set(item.id, { name: item.name, sell: item.sell });
  for (const item of PETS) map.set(item.id, { name: item.name, sell: item.sell });
  for (const item of FISH) map.set(`fish:${item.name}`, { name: item.name, sell: item.value });
  for (const item of ANIMALS) map.set(`animal:${item.name}`, { name: item.name, sell: item.value });
  for (const item of ORES) map.set(`ore:${item.name}`, { name: item.name, sell: item.value });
  for (const item of TREASURES) map.set(`treasure:${item.name}`, { name: item.name, sell: item.value });

  return map;
}

function findShopItem(query: string): any | null {
  const value = query.toLowerCase();
  return SHOP.find((item) => item.id.toLowerCase() === value || item.name.toLowerCase() === value)
    || SHOP.find((item) => item.name.toLowerCase().includes(value))
    || null;
}

function findPet(query: string): any | null {
  const value = query.toLowerCase();
  return PETS.find((pet) => pet.id.toLowerCase() === value || pet.name.toLowerCase() === value)
    || PETS.find((pet) => pet.name.toLowerCase().includes(value))
    || null;
}

function findOwnedPet(user: any, query: string): string | null {
  const value = query.toLowerCase();
  const owned = Object.keys(user.pets || {});
  const exact = owned.find((id) => {
    const pet = PETS.find((entry) => entry.id === id);
    return id.toLowerCase() === value || pet?.name.toLowerCase() === value;
  });

  if (exact) return exact;

  return owned.find((id) => PETS.find((entry) => entry.id === id)?.name.toLowerCase().includes(value)) || null;
}

function parseBuySell(ctx: CommandContext): { query: string; quantity: number } {
  const args = ctx.args.slice();
  let quantity = 1;

  if (args.length > 1 && /^\d+$/.test(args[args.length - 1])) {
    quantity = Math.max(1, parseInt(args.pop() as string, 10));
  }

  return { query: args.join(' ').trim(), quantity };
}

function handValue(hand: any[]): number {
  let total = hand.reduce((sum, card) => sum + card.value, 0);
  let aces = hand.filter((card) => card.rank === 'A').length;

  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }

  return total;
}

function drawCard(): any {
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suits = ['♠️', '♥️', '♦️', '♣️'];
  const rank = pick(ranks);
  const value = rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank);

  return { rank, suit: pick(suits), value };
}

function handText(hand: any[]): string {
  return hand.map((card) => `${card.rank}${card.suit}`).join(' ');
}

const balanceCommand: CommandDefinition = {
  name: 'balance',
  category: 'Adventure',
  description: 'Show your wallet and bank balance',
  usage: 'balance',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `💰 Wallet: ${economy.formatAmount(user.wallet)}`,
        `🏦 Bank: ${economy.formatAmount(user.bank)}`,
        `Total: ${economy.formatAmount(user.wallet + user.bank)}`
      ].join('\n')
    );
  }
};

const bankbalanceCommand: CommandDefinition = {
  name: 'bankbalance',
  category: 'Adventure',
  description: 'Show your bank balance',
  usage: 'bankbalance',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🏦 Bank balance: ${economy.formatAmount(user.bank)}`
    );
  }
};

const depositCommand: CommandDefinition = {
  name: 'deposit',
  category: 'Adventure',
  description: 'Move money from your wallet to the bank',
  usage: 'deposit <amount|all>',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const amount = economy.parseAmount(ctx.args[0], user);

    if (!amount) return missing(ctx, 'deposit <amount|all>');
    if (!economy.deposit(ctx.userJid, amount)) return failed(ctx, 'You do not have that much in your wallet.');

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Deposited ${economy.formatAmount(amount)}.\n🏦 Bank: ${economy.formatAmount(economy.get(ctx.userJid).bank)}`
    );
  }
};

const withdrawCommand: CommandDefinition = {
  name: 'withdraw',
  category: 'Adventure',
  description: 'Move money from your bank to your wallet',
  usage: 'withdraw <amount|all>',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const amount = economy.parseAmount(ctx.args[0], { ...user, wallet: user.bank });

    if (!amount) return missing(ctx, 'withdraw <amount|all>');
    if (!economy.withdraw(ctx.userJid, amount)) return failed(ctx, 'You do not have that much in the bank.');

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Withdrew ${economy.formatAmount(amount)}.\n💰 Wallet: ${economy.formatAmount(economy.get(ctx.userJid).wallet)}`
    );
  }
};

const dailyCommand: CommandDefinition = {
  name: 'daily',
  category: 'Adventure',
  description: 'Claim your daily reward',
  usage: 'daily',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const now = Date.now();
    const wait = 24 * 60 * 60 * 1000;

    if (now - user.lastDaily < wait) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ Your next daily reward is in ${economy.formatDuration(wait - (now - user.lastDaily))}.`
      );
    }

    const streak = now - user.lastDaily <= wait * 2 ? user.dailyStreak + 1 : 1;
    const reward = 100 + streak * 20 + randomInt(0, 50);

    economy.update(ctx.userJid, {
      wallet: user.wallet + reward,
      lastDaily: now,
      dailyStreak: streak
    });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎁 Daily reward: ${economy.formatAmount(reward)}\n🔥 Streak: ${streak} day(s)\n💰 Wallet: ${economy.formatAmount(user.wallet + reward)}`
    );
  }
};

const weeklyCommand: CommandDefinition = {
  name: 'weekly',
  category: 'Adventure',
  description: 'Claim your weekly reward',
  usage: 'weekly',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const now = Date.now();
    const wait = 7 * 24 * 60 * 60 * 1000;

    if (now - user.lastWeekly < wait) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ Your next weekly reward is in ${economy.formatDuration(wait - (now - user.lastWeekly))}.`
      );
    }

    const reward = 500 + randomInt(0, 500);
    economy.update(ctx.userJid, { wallet: user.wallet + reward, lastWeekly: now });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎁 Weekly reward: ${economy.formatAmount(reward)}\n💰 Wallet: ${economy.formatAmount(user.wallet + reward)}`
    );
  }
};

const dailychallengeCommand: CommandDefinition = {
  name: 'dailychallenge',
  category: 'Adventure',
  description: 'Complete a daily challenge for a reward',
  usage: 'dailychallenge',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const now = Date.now();
    const wait = 24 * 60 * 60 * 1000;

    if (now - user.lastChallenge < wait) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ Your next challenge is in ${economy.formatDuration(wait - (now - user.lastChallenge))}.`
      );
    }

    const challenge = pick(CHALLENGES);
    const reward = 150 + randomInt(0, 150);
    economy.update(ctx.userJid, { wallet: user.wallet + reward, lastChallenge: now });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎯 Daily challenge: ${challenge}\n🎁 Reward: ${economy.formatAmount(reward)}`
    );
  }
};

const workCommand: CommandDefinition = {
  name: 'work',
  category: 'Adventure',
  description: 'Work a job for money',
  usage: 'work',
  handler: async (ctx) => {
    if (cooldown(ctx, 'work', 60 * 60 * 1000)) return;

    const job = pick(JOBS);
    const reward = randomInt(job.min, job.max);
    economy.add(ctx.userJid, reward);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `💼 You worked as a ${job.name} and earned ${economy.formatAmount(reward)}.`
    );
  }
};

const begCommand: CommandDefinition = {
  name: 'beg',
  category: 'Adventure',
  description: 'Beg for a small amount of money',
  usage: 'beg',
  handler: async (ctx) => {
    if (cooldown(ctx, 'beg', 5 * 60 * 1000)) return;

    if (Math.random() < 0.3) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, '🥲 Nobody gave you anything this time.');
    }

    const reward = randomInt(5, 30);
    economy.add(ctx.userJid, reward);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🙏 Someone gave you ${economy.formatAmount(reward)}.`
    );
  }
};

const gambleCommand: CommandDefinition = {
  name: 'gamble',
  category: 'Adventure',
  description: 'Gamble your wallet money',
  usage: 'gamble <amount>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'gamble <amount>');
    if (!amount) return;
    if (cooldown(ctx, 'gamble', 30 * 1000)) return;

    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    if (Math.random() < 0.5) {
      economy.add(ctx.userJid, amount * 2);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `🎉 You won ${economy.formatAmount(amount)}!\n💰 Wallet: ${economy.formatAmount(economy.get(ctx.userJid).wallet)}`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `💸 You lost ${economy.formatAmount(amount)}.\n💰 Wallet: ${economy.formatAmount(economy.get(ctx.userJid).wallet)}`
    );
  }
};

const diceCommand: CommandDefinition = {
  name: 'dice',
  category: 'Adventure',
  description: 'Roll dice against the bot',
  usage: 'dice <amount>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'dice <amount>');
    if (!amount) return;
    if (cooldown(ctx, 'dice', 30 * 1000)) return;

    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    const player = randomInt(1, 6);
    const dealer = randomInt(1, 6);

    if (player > dealer) {
      economy.add(ctx.userJid, amount * 2);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `🎲 You: ${player} | Bot: ${dealer}\n🎉 You won ${economy.formatAmount(amount)}!`
      );
    }

    if (player === dealer) {
      economy.add(ctx.userJid, amount);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `🎲 You: ${player} | Bot: ${dealer}\n🤝 It's a tie. Your bet was returned.`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎲 You: ${player} | Bot: ${dealer}\n💸 You lost ${economy.formatAmount(amount)}.`
    );
  }
};

const slotsCommand: CommandDefinition = {
  name: 'slots',
  category: 'Adventure',
  description: 'Spin the slot machine',
  usage: 'slots <amount>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'slots <amount>');
    if (!amount) return;
    if (cooldown(ctx, 'slots', 30 * 1000)) return;

    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    const symbols = ['🍒', '🍋', '🔔', '⭐', '💎'];
    const result = [pick(symbols), pick(symbols), pick(symbols)];
    const counts = result.reduce((map: Record<string, number>, symbol) => {
      map[symbol] = (map[symbol] || 0) + 1;
      return map;
    }, {});
    const best = Math.max(...Object.values(counts));

    if (best === 3) {
      economy.add(ctx.userJid, amount * 5);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `${result.join(' | ')}\n🎉 Jackpot! You won ${economy.formatAmount(amount * 4)}.`
      );
    }

    if (best === 2) {
      economy.add(ctx.userJid, amount * 2);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `${result.join(' | ')}\n✨ Two of a kind! You won ${economy.formatAmount(amount)}.`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `${result.join(' | ')}\n💸 No match. You lost ${economy.formatAmount(amount)}.`
    );
  }
};

const rouletteCommand: CommandDefinition = {
  name: 'roulette',
  category: 'Adventure',
  description: 'Bet on roulette colors',
  usage: 'roulette <amount> <red|black|green>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'roulette <amount> <red|black|green>');
    if (!amount) return;

    const color = (ctx.args[1] || '').toLowerCase();

    if (!['red', 'black', 'green'].includes(color)) {
      return missing(ctx, 'roulette <amount> <red|black|green>');
    }

    if (cooldown(ctx, 'roulette', 30 * 1000)) return;
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    const red = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    const spin = randomInt(0, 36);
    const result = spin === 0 ? 'green' : red.has(spin) ? 'red' : 'black';

    if (result === color) {
      const multiplier = color === 'green' ? 14 : 2;
      economy.add(ctx.userJid, amount * multiplier);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `🎡 Spin: ${spin} (${result})\n🎉 You won ${economy.formatAmount(amount * (multiplier - 1))}.`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎡 Spin: ${spin} (${result})\n💸 You lost ${economy.formatAmount(amount)}.`
    );
  }
};

const blackjackCommand: CommandDefinition = {
  name: 'blackjack',
  category: 'Adventure',
  description: 'Play a quick hand of blackjack',
  usage: 'blackjack <amount>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'blackjack <amount>');
    if (!amount) return;
    if (cooldown(ctx, 'blackjack', 60 * 1000)) return;
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    const player = [drawCard(), drawCard()];
    const dealer = [drawCard(), drawCard()];

    while (handValue(dealer) < 17) dealer.push(drawCard());

    const playerTotal = handValue(player);
    const dealerTotal = handValue(dealer);
    const lines = [
      `🃏 You: ${handText(player)} (${playerTotal})`,
      `🤖 Dealer: ${handText(dealer)} (${dealerTotal})`
    ];

    if (playerTotal > 21) {
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `${lines.join('\n')}\n💸 Bust! You lost ${economy.formatAmount(amount)}.`);
    }

    if (dealerTotal > 21 || playerTotal > dealerTotal) {
      economy.add(ctx.userJid, amount * 2);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `${lines.join('\n')}\n🎉 You won ${economy.formatAmount(amount)}!`);
    }

    if (playerTotal === dealerTotal) {
      economy.add(ctx.userJid, amount);
      return replies.reply(ctx.sock, ctx.msg, ctx.sender, `${lines.join('\n')}\n🤝 Push. Your bet was returned.`);
    }

    return replies.reply(ctx.sock, ctx.msg, ctx.sender, `${lines.join('\n')}\n💸 You lost ${economy.formatAmount(amount)}.`);
  }
};

const arenaCommand: CommandDefinition = {
  name: 'arena',
  category: 'Adventure',
  description: 'Fight an enemy in the arena',
  usage: 'arena',
  handler: async (ctx) => {
    if (cooldown(ctx, 'arena', 30 * 60 * 1000)) return;

    const user = economy.get(ctx.userJid);
    const enemy = pick(ENEMIES);
    const chance = Math.min(0.85, 0.45 + user.level * 0.03);

    if (Math.random() < chance) {
      const reward = enemy.reward + randomInt(0, 40);
      economy.add(ctx.userJid, reward);
      userModel.addXp(ctx.userJid, enemy.xp);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⚔️ You defeated ${enemy.name}!\n🎁 Reward: ${economy.formatAmount(reward)}\n✨ XP: ${enemy.xp}`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `⚔️ ${enemy.name} defeated you. Better luck next time.`
    );
  }
};

const dungeonCommand: CommandDefinition = {
  name: 'dungeon',
  category: 'Adventure',
  description: 'Explore a dungeon for rewards',
  usage: 'dungeon',
  handler: async (ctx) => {
    if (cooldown(ctx, 'dungeon', 2 * 60 * 60 * 1000)) return;

    const user = economy.get(ctx.userJid);
    const dungeon = pick(DUNGEONS);
    const chance = Math.min(0.8, 0.4 + user.level * 0.025);

    if (Math.random() < chance) {
      const reward = dungeon.reward + randomInt(0, 80);
      economy.add(ctx.userJid, reward);
      userModel.addXp(ctx.userJid, dungeon.xp);
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `🏰 You cleared ${dungeon.name}!\n🎁 Reward: ${economy.formatAmount(reward)}\n✨ XP: ${dungeon.xp}`
      );
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🏰 You got lost in ${dungeon.name} and returned empty-handed.`
    );
  }
};

const fishCommand: CommandDefinition = {
  name: 'fish',
  category: 'Adventure',
  description: 'Go fishing for items',
  usage: 'fish',
  handler: async (ctx) => {
    if (cooldown(ctx, 'fish', 2 * 60 * 1000)) return;

    const catchItem = pick(FISH);
    economy.addItem(ctx.userJid, `fish:${catchItem.name}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎣 You caught a ${catchItem.name} (${catchItem.rarity}).\nSell value: ${economy.formatAmount(catchItem.value)}`
    );
  }
};

const huntCommand: CommandDefinition = {
  name: 'hunt',
  category: 'Adventure',
  description: 'Hunt for animals',
  usage: 'hunt',
  handler: async (ctx) => {
    if (cooldown(ctx, 'hunt', 3 * 60 * 1000)) return;

    const animal = pick(ANIMALS);
    economy.addItem(ctx.userJid, `animal:${animal.name}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🏹 You hunted a ${animal.name} (${animal.rarity}).\nSell value: ${economy.formatAmount(animal.value)}`
    );
  }
};

const mineCommand: CommandDefinition = {
  name: 'mine',
  category: 'Adventure',
  description: 'Mine for ores',
  usage: 'mine',
  handler: async (ctx) => {
    if (cooldown(ctx, 'mine', 2 * 60 * 1000)) return;

    const ore = pick(ORES);
    economy.addItem(ctx.userJid, `ore:${ore.name}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `⛏️ You mined ${ore.name} (${ore.rarity}).\nSell value: ${economy.formatAmount(ore.value)}`
    );
  }
};

const treasureCommand: CommandDefinition = {
  name: 'treasure',
  category: 'Adventure',
  description: 'Search for treasure',
  usage: 'treasure',
  handler: async (ctx) => {
    if (cooldown(ctx, 'treasure', 6 * 60 * 60 * 1000)) return;

    const treasure = pick(TREASURES);
    economy.add(ctx.userJid, treasure.value);
    economy.addItem(ctx.userJid, `treasure:${treasure.name}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🗺️ You found a ${treasure.name} (${treasure.rarity})!\n🎁 Value: ${economy.formatAmount(treasure.value)}`
    );
  }
};

const buyCommand: CommandDefinition = {
  name: 'buy',
  category: 'Adventure',
  description: 'Buy an item or pet from the shop',
  usage: 'buy <item> [quantity]',
  handler: async (ctx) => {
    const { query, quantity } = parseBuySell(ctx);
    if (!query) return missing(ctx, 'buy <item> [quantity]');

    const item = findShopItem(query);
    const pet = findPet(query);
    const exactItem = item
      ? item.id.toLowerCase() === query.toLowerCase() || item.name.toLowerCase() === query.toLowerCase()
      : false;
    const exactPet = pet
      ? pet.id.toLowerCase() === query.toLowerCase() || pet.name.toLowerCase() === query.toLowerCase()
      : false;
    const buyPet = Boolean(pet && (exactPet || !item) && !exactItem);
    const entry = buyPet ? pet : item;

    if (!entry) return failed(ctx, 'I could not find that item in the shop.');

    const amount = buyPet ? 1 : quantity;
    const price = entry.price * amount;
    const user = economy.get(ctx.userJid);

    if (user.wallet < price) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `❌ You need ${economy.formatAmount(price)} but only have ${economy.formatAmount(user.wallet)}.`
      );
    }

    economy.spend(ctx.userJid, price);

    if (buyPet) {
      economy.addPet(ctx.userJid, pet.id);
    } else {
      economy.addItem(ctx.userJid, item.id, amount);
    }

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Bought ${buyPet ? entry.name : `${amount}x ${entry.name}`} for ${economy.formatAmount(price)}.`
    );
  }
};

const sellCommand: CommandDefinition = {
  name: 'sell',
  category: 'Adventure',
  description: 'Sell items from your inventory',
  usage: 'sell <item> [quantity]',
  handler: async (ctx) => {
    const { query, quantity } = parseBuySell(ctx);
    if (!query) return missing(ctx, 'sell <item> [quantity]');

    const map = catalog();
    const match = [...map.entries()].find(([id, entry]) => {
      const value = query.toLowerCase();
      return id.toLowerCase() === value || entry.name.toLowerCase() === value || entry.name.toLowerCase().includes(value);
    });

    if (!match) return failed(ctx, 'I could not find that item in your inventory.');

    const [id, entry] = match;

    if (!economy.removeItem(ctx.userJid, id, quantity)) {
      return failed(ctx, 'You do not have that many of that item.');
    }

    const total = entry.sell * quantity;
    economy.add(ctx.userJid, total);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Sold ${quantity}x ${entry.name} for ${economy.formatAmount(total)}.`
    );
  }
};

const shopCommand: CommandDefinition = {
  name: 'shop',
  category: 'Adventure',
  description: 'Show the shop',
  usage: 'shop',
  handler: async (ctx) => {
    const lines = SHOP.map((item) => `• ${item.name} — ${economy.formatAmount(item.price)}\n  ${item.description}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Shop*\n${lines.join('\n')}`
    );
  }
};

const inventoryCommand: CommandDefinition = {
  name: 'inventory',
  category: 'Adventure',
  description: 'Show your inventory and pets',
  usage: 'inventory',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const map = catalog();
    const items = Object.entries(user.inventory)
      .filter(([, count]) => Number(count) > 0)
      .map(([id, count]) => {
        const entry = map.get(id);
        return `• ${entry?.name || id} x${count}`;
      });
    const pets = Object.entries(user.pets)
      .map(([id, pet]: [string, any]) => {
        const entry = PETS.find((item) => item.id === id);
        return `• ${entry?.name || id} (Lv. ${pet.level})`;
      });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `*Inventory*${items.length ? `\n${items.join('\n')}` : '\nNo items.'}`,
        `*Pets*${pets.length ? `\n${pets.join('\n')}` : '\nNo pets.'}`
      ].join('\n\n')
    );
  }
};

const petstoreCommand: CommandDefinition = {
  name: 'petstore',
  category: 'Adventure',
  description: 'Show pets for sale',
  usage: 'petstore',
  handler: async (ctx) => {
    const lines = PETS.map((pet) => `• ${pet.name} — ${economy.formatAmount(pet.price)}`);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Pet store*\n${lines.join('\n')}\n\nBuy with ${config.prefix}buy <pet>.`
    );
  }
};

const petfeedCommand: CommandDefinition = {
  name: 'petfeed',
  category: 'Adventure',
  description: 'Feed and level up a pet',
  usage: 'petfeed <pet>',
  handler: async (ctx) => {
    if (!ctx.args.length) return missing(ctx, 'petfeed <pet>');

    const user = economy.get(ctx.userJid);
    const id = findOwnedPet(user, ctx.args.join(' '));

    if (!id) return failed(ctx, 'You do not own that pet.');

    const cost = 25;

    if (user.wallet < cost) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `❌ Feeding costs ${economy.formatAmount(cost)}.`
      );
    }

    economy.spend(ctx.userJid, cost);
    user.pets[id].level += 1;
    user.pets[id].lastFed = Date.now();
    economy.update(ctx.userJid, { pets: user.pets });

    const pet = PETS.find((entry) => entry.id === id);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🍖 Fed ${pet?.name || id}. It is now level ${user.pets[id].level}.`
    );
  }
};

const petsellCommand: CommandDefinition = {
  name: 'petsell',
  category: 'Adventure',
  description: 'Sell a pet',
  usage: 'petsell <pet>',
  handler: async (ctx) => {
    if (!ctx.args.length) return missing(ctx, 'petsell <pet>');

    const user = economy.get(ctx.userJid);
    const id = findOwnedPet(user, ctx.args.join(' '));

    if (!id) return failed(ctx, 'You do not own that pet.');

    const pet = PETS.find((entry) => entry.id === id);
    const owned = user.pets[id];
    const value = Math.floor((pet?.sell || 0) * (1 + (owned.level - 1) * 0.1));

    economy.removePet(ctx.userJid, id);
    economy.add(ctx.userJid, value);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✅ Sold ${pet?.name || id} for ${economy.formatAmount(value)}.`
    );
  }
};

const giftCommand: CommandDefinition = {
  name: 'gift',
  category: 'Adventure',
  description: 'Gift money to another user',
  usage: 'gift <amount> <number|@mention>',
  handler: async (ctx) => {
    const target = targetFromArgs(ctx, 1);
    const user = economy.get(ctx.userJid);
    const amount = economy.parseAmount(ctx.args[0], user);

    if (!target) return missing(ctx, 'gift <amount> <number|@mention>');
    if (!amount) return missing(ctx, 'gift <amount> <number|@mention>');
    if (groupHelpers.normalizeJid(target) === groupHelpers.normalizeJid(ctx.userJid)) {
      return failed(ctx, 'You cannot gift money to yourself.');
    }
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough money.');

    economy.add(target, amount);

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎁 Gifted ${economy.formatAmount(amount)} to ${groupHelpers.participantLabel({ id: target })}.`
    );
  }
};

const levelupCommand: CommandDefinition = {
  name: 'levelup',
  category: 'Adventure',
  description: 'Claim a reward for your current level',
  usage: 'levelup',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const level = levelFromXp(user.xp);
    const { nextLevelXp } = getLevelProgress(user.xp);

    if (level <= user.claimedLevel) {
      return replies.reply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⭐ Level: ${level}\nXP: ${user.xp}\n${nextLevelXp} XP to next level.`
      );
    }

    const reward = level * 50;
    economy.update(ctx.userJid, {
      wallet: user.wallet + reward,
      claimedLevel: level
    });

    return replies.reply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎉 Level ${level} reward: ${economy.formatAmount(reward)}!`
    );
  }
};

const tiersCommand: CommandDefinition = {
  name: 'tiers',
  category: 'Adventure',
  description: 'Show the available tiers',
  usage: 'tiers',
  handler: async (ctx) => {
    const user = userModel.getUser(ctx.userJid);
    const level = levelFromXp(user.xp);
    const currentTier = getTierName(level);
    const tiers = [...config.tiers]
      .sort((a: any, b: any) => a.minLevel - b.minLevel)
      .map((tier: any) => {
        const label = tier.name === currentTier ? `*${tier.name}* ✓` : tier.name;
        return `║│ ✰ ${label}`;
      });

    const text = [
      '╔══〔  *Available Tiers*  〕══❒',
      '║┌──────────◆',
      ...tiers,
      '║└──────────◆',
      '╚═════════════════❒'
    ].join('\n');

    return ctx.sock.sendMessage(ctx.sender, { text, raw: true }, { quoted: ctx.msg });
  }
};

module.exports = [
  balanceCommand,
  bankbalanceCommand,
  begCommand,
  blackjackCommand,
  buyCommand,
  dailyCommand,
  dailychallengeCommand,
  depositCommand,
  diceCommand,
  dungeonCommand,
  fishCommand,
  gambleCommand,
  giftCommand,
  huntCommand,
  inventoryCommand,
  levelupCommand,
  mineCommand,
  petfeedCommand,
  petsellCommand,
  petstoreCommand,
  tiersCommand,
  rouletteCommand,
  sellCommand,
  shopCommand,
  slotsCommand,
  treasureCommand,
  weeklyCommand,
  withdrawCommand,
  workCommand,
  arenaCommand
];

export {};
