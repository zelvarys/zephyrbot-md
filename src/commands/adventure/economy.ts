import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const confirmations = require('../../utils/confirmations');
const adventureReplyState = require('../../utils/adventureReplyState');
const groupHelpers = require('../../utils/groupHelpers');
const economy = require('../../models/economyModel');
const userModel = require('../../models/userModel');
const { getTierName, levelFromXp } = require('../../utils/formatHelpers');
const economyCards = require('../../services/media/economyCards');
const content = require('../../../content/economy.json');

const SHOP: any[] = content.shop || [];
const FISH: any[] = content.fish || [];
const ANIMALS: any[] = content.animals || [];
const ORES: any[] = content.ores || [];
const ENEMIES: any[] = content.enemies || [];
const DUNGEONS: any[] = content.dungeons || [];
const TREASURES: any[] = content.treasures || [];
const JOBS: any[] = content.jobs || [];
const CHALLENGES: any[] = (content.challenges || []).filter(
  (challenge: any) => challenge && typeof challenge === 'object' && challenge.id && challenge.description
);
const SHOP_CATEGORIES = ['Fishing', 'Tools', 'Hunting', 'Weapons', 'Armor', 'Consumables'];
const GIFT_USAGE = 'gift <amount> @mention';
const DUNGEON_FLOORS = 3;

function missing(ctx: CommandContext, usage: string | string[]) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.missingInput(usage, config.prefix));
}

function failed(ctx: CommandContext, reason?: string) {
  return replies.reply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
}

function rawMissing(ctx: CommandContext, usage: string | string[]) {
  const usages = Array.isArray(usage) ? usage : [usage];
  const text = ['✗ Missing input.', ...usages.map((entry) => `*${config.prefix}${entry}*`)].join('\n');
  return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, text);
}

function rawFailed(ctx: CommandContext, reason?: string) {
  return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, replies.invalidInput(reason));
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

async function senderPhoneNumber(ctx: CommandContext): Promise<string> {
  const key = ctx.msg?.key || {};

  for (const candidate of [key.participantAlt, key.remoteJidAlt]) {
    const value = String(candidate || '');
    if (value.endsWith('@s.whatsapp.net')) return groupHelpers.jidToNumber(value);
  }

  if (String(ctx.userJid || '').endsWith('@lid')) {
    try {
      const pn = await ctx.sock.signalRepository?.lidMapping?.getPNForLID?.(ctx.userJid);
      if (pn) return groupHelpers.jidToNumber(pn);
    } catch (err) {
      // Fall through to group metadata below.
    }
  }

  if (String(ctx.sender || '').endsWith('@g.us')) {
    try {
      const metadata = await groupHelpers.getMetadata(ctx.sock, ctx.sender);
      const participant = groupHelpers.findParticipant(metadata, ctx.userJid);
      const phone = String(participant?.phoneNumber || participant?.phone || '');
      if (phone.endsWith('@s.whatsapp.net')) return groupHelpers.jidToNumber(phone);
    } catch (err) {
      // Fall back to the JID itself.
    }
  }

  return groupHelpers.jidToNumber(ctx.userJid);
}

function cooldown(ctx: CommandContext, key: string, milliseconds: number): boolean {
  const remaining = economy.cooldownRemaining(ctx.userJid, key);

  if (remaining > 0) {
    replies.rawReply(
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
      `✗ You only have ${economy.formatAmount(user.wallet)} in your wallet.`
    );
    return null;
  }

  return amount;
}

function catalog(): Map<string, any> {
  const map = new Map<string, any>();

  for (const item of SHOP) map.set(item.id, { ...item, sell: Math.floor(item.price / 2) });
  for (const item of FISH) map.set(`fish:${item.name}`, { name: item.name, sell: item.value });
  for (const item of ANIMALS) map.set(`animal:${item.name}`, { name: item.name, sell: item.value });
  for (const item of ORES) map.set(`ore:${item.name}`, { name: item.name, sell: item.value });
  for (const item of TREASURES) map.set(`treasure:${item.name}`, { name: item.name, sell: item.value });

  return map;
}

function bestGear(user: any, stat: 'attack' | 'defense'): any | null {
  let best: any = null;

  for (const [id, count] of Object.entries(user.inventory || {})) {
    if (Number(count) <= 0) continue;
    const entry = SHOP.find((item) => item.id === id);
    if (!entry || typeof entry[stat] !== 'number') continue;
    if (!best || entry[stat] > best[stat]) best = entry;
  }

  return best;
}

function combatStats(user: any) {
  const level = Math.max(1, Number(user.level) || 1);
  const weapon = bestGear(user, 'attack');
  const armor = bestGear(user, 'defense');

  return {
    level,
    weapon,
    armor,
    attack: 10 + level * 2 + (weapon?.attack || 0),
    defense: 2 + level + (armor?.defense || 0),
    maxHealth: economy.maxHealth(user)
  };
}

function accessibleEnemies(user: any): any[] {
  const level = Math.max(1, Number(user.level) || 1);
  const cap = 50 + level * 40;
  const pool = ENEMIES.filter((enemy) => enemy.hp <= cap);
  return pool.length ? pool : [ENEMIES.reduce((weakest, enemy) => enemy.hp < weakest.hp ? enemy : weakest, ENEMIES[0])];
}

function enemyCombatStats(enemy: any) {
  const hp = Math.max(1, Math.floor(Number(enemy.hp) || 1));
  const explicitAttack = Number(enemy.attack);
  const explicitDefense = Number(enemy.defense);

  return {
    ...enemy,
    hp,
    maxHp: hp,
    attack: Number.isFinite(explicitAttack) && explicitAttack > 0
      ? Math.floor(explicitAttack)
      : Math.max(5, Math.floor(hp / 4)),
    defense: Number.isFinite(explicitDefense) && explicitDefense >= 0
      ? Math.floor(explicitDefense)
      : Math.max(0, Math.floor(hp / 50))
  };
}

function dungeonEnemyPool(user: any): any[] {
  const seen = new Set<string>();

  return accessibleEnemies(user)
    .map(enemyCombatStats)
    .filter((enemy) => {
      if (seen.has(enemy.name)) return false;
      seen.add(enemy.name);
      return true;
    })
    .sort((a, b) => (a.hp - b.hp) || (a.attack - b.attack) || (a.defense - b.defense));
}

function dungeonEnemyAt(run: any, floor: number) {
  const pool = run.enemyPool || [];
  if (!pool.length) return enemyCombatStats(ENEMIES[0]);

  const offset = floor - 1;
  const index = run.enemyStart + offset;

  if (index < pool.length) return pool[index];

  const base = pool[pool.length - 1];
  const extra = Math.max(1, index - pool.length + 1);
  const scale = 1 + extra * 0.35;

  return enemyCombatStats({
    ...base,
    hp: Math.ceil(base.hp * scale),
    attack: Math.ceil(base.attack * scale),
    defense: Math.max(base.defense, Math.floor(base.defense * scale))
  });
}

function simulateFight(jid: string, user: any, enemy: any) {
  const stats = combatStats(user);
  const max = stats.maxHealth;
  const foe = enemyCombatStats(enemy);
  const enemyDefense = foe.defense;
  const enemyAttack = foe.attack;
  const potion = SHOP.find((item) => item.id === 'health_potion');
  const potionHeal = Math.max(1, Math.floor(Number(potion?.heal) || 100));
  let health = typeof user.health === 'number' ? Math.min(user.health, max) : max;
  let enemyHealth = foe.hp;
  let rounds = 0;
  let damageTaken = 0;
  let potionsUsed = 0;
  let healed = 0;
  let won = false;

  for (rounds = 1; rounds <= 20; rounds++) {
    const damage = Math.max(1, stats.attack + randomInt(-2, 2) - enemyDefense);
    enemyHealth = Math.max(0, enemyHealth - damage);

    if (enemyHealth <= 0) {
      won = true;
      break;
    }

    const incoming = Math.max(
      1,
      enemyAttack + randomInt(-1, 2) - Math.floor(stats.defense / 2)
    );
    health = Math.max(0, health - incoming);
    damageTaken += incoming;

    if (health <= 0) break;

    if (health <= Math.floor(max * 0.35) && potionsUsed < 2 && economy.itemCount(jid, 'health_potion') > 0) {
      if (economy.removeItem(jid, 'health_potion', 1)) {
        const restored = Math.min(potionHeal, max - health);
        health += restored;
        healed += restored;
        potionsUsed++;
      }
    }
  }

  if (won && enemyHealth <= 0) {
    return {
      win: true,
      health: Math.max(1, health),
      maxHealth: max,
      rounds,
      damageTaken,
      potionsUsed,
      healed,
      stats
    };
  }

  return {
    win: false,
    health: Math.max(1, Math.floor(max * 0.5)),
    maxHealth: max,
    rounds,
    damageTaken,
    potionsUsed,
    healed,
    stats
  };
}

function challengeDefinition(id: string): any | null {
  return CHALLENGES.find((challenge: any) => challenge.id === id) || null;
}

function progressChallenge(jid: string, id: string, amount = 1) {
  const user = economy.get(jid);
  const current = user.dailyChallenge;

  if (!current || typeof current !== 'object' || current.id !== id) return;

  const definition = challengeDefinition(id);
  const target = Math.max(1, Math.floor(Number(current.target) || definition?.target || 1));
  const existing = Math.max(0, Math.floor(Number(current.progress) || 0));

  if (existing >= target) return;

  const progress = Math.min(
    target,
    existing + Math.max(1, Math.floor(Number(amount) || 1))
  );
  const xp = Math.max(
    1,
    Math.floor(Number(current.xp) || Number(definition?.xp) || 1)
  );

  economy.update(jid, {
    dailyChallenge: {
      ...current,
      id,
      description: current.description || definition?.description || id,
      target,
      reward: Math.max(1, Math.floor(Number(current.reward) || definition?.reward || 150)),
      xp,
      progress
    }
  });
}

function playerHealth(user: any, stats: any): number {
  const value = Number(user.health);
  if (!Number.isFinite(value)) return stats.maxHealth;
  return Math.max(1, Math.min(Math.floor(value), stats.maxHealth));
}

function resolveArenaFight(attackerJid: string, defenderJid: string) {
  const attacker = economy.get(attackerJid);
  const defender = economy.get(defenderJid);
  const attackerStats = combatStats(attacker);
  const defenderStats = combatStats(defender);
  const attackerHealth = playerHealth(attacker, attackerStats);
  const defenderHealth = playerHealth(defender, defenderStats);
  const attackerExpEdge = Math.floor(attackerStats.level / 10);
  const defenderExpEdge = Math.floor(defenderStats.level / 10);
  const attackerDamage = Math.max(
    1,
    attackerStats.attack + attackerExpEdge - Math.floor(defenderStats.defense / 2)
  );
  const defenderDamage = Math.max(
    1,
    defenderStats.attack + defenderExpEdge - Math.floor(attackerStats.defense / 2)
  );
  const attackerRounds = Math.ceil(defenderHealth / attackerDamage);
  const defenderRounds = Math.ceil(attackerHealth / defenderDamage);
  const attackerXp = Math.max(0, Number(attacker.xp) || 0);
  const defenderXp = Math.max(0, Number(defender.xp) || 0);
  let attackerWins: boolean;

  if (attackerRounds !== defenderRounds) {
    attackerWins = attackerRounds < defenderRounds;
  } else if (attackerXp !== defenderXp) {
    attackerWins = attackerXp > defenderXp;
  } else {
    attackerWins = attackerHealth >= defenderHealth;
  }

  return {
    attacker,
    defender,
    attackerStats,
    defenderStats,
    attackerHealth,
    defenderHealth,
    attackerRounds,
    defenderRounds,
    attackerWins
  };
}

function dungeonLeaveText(run: any) {
  const suffix = run.cleared > 0 ? ` after clearing ${run.cleared} floor(s).` : '.';
  return `✓ You left ${run.dungeon.name}${suffix}`;
}

function sendDungeonStartPrompt(sock: any, msg: any, sender: string, userJid: string, run: any) {
  const user = economy.get(userJid);
  const stats = combatStats(user);
  const token = confirmations.create(sender, userJid, {
    command: 'dungeon',
    onConfirm: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      if (!run.started) {
        economy.setCooldown(userJid, 'dungeon', 2 * 60 * 60 * 1000);
        run.started = true;
      }

      const currentUser = economy.get(userJid);
      run.enemyPool = dungeonEnemyPool(currentUser);
      const maxStart = Math.max(
        0,
        Math.min(run.enemyPool.length - DUNGEON_FLOORS, Math.floor(run.enemyPool.length / 2) - 1)
      );
      run.enemyStart = randomInt(0, maxStart);
      run.floor = 1;
      run.enemy = dungeonEnemyAt(run, 1);

      await sendDungeonFloorPrompt(activeSock, activeMsg, activeSender, userJid, run);
    },
    onCancel: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      await replies.plainReply(activeSock, activeMsg, activeSender, dungeonLeaveText(run));
    }
  });

  return confirmations.prompt(sock, msg, sender, {
    body: [
      `*Dungeon — ${run.dungeon.name}*`,
      '',
      `*Attack:* ${stats.attack} | *Defense:* ${stats.defense} | *HP:* ${playerHealth(user, stats)}/${stats.maxHealth}`,
      `*Cleared:* ${run.cleared} | *Earned:* ${economy.formatAmount(run.gold)} | *Points:* ${run.points}`
    ].join('\n'),
    footer: 'Start dungeon?',
    confirmText: 'Start',
    cancelText: 'Leave',
    token
  });
}

function sendDungeonFloorPrompt(sock: any, msg: any, sender: string, userJid: string, run: any) {
  const user = economy.get(userJid);
  const stats = combatStats(user);
  const enemy = enemyCombatStats(run.enemy);

  const token = confirmations.create(sender, userJid, {
    command: 'dungeon',
    onConfirm: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      const currentUser = economy.get(userJid);
      const fight = simulateFight(userJid, currentUser, run.enemy);
      const patch: any = { health: fight.health };
      if (fight.damageTaken > 0 || !fight.win) patch.lastDamageAt = Date.now();
      economy.update(userJid, patch);

      if (!fight.win) {
        await replies.plainReply(
          activeSock,
          activeMsg,
          activeSender,
          [
            `✗ ${run.enemy.name} defeated you in ${fight.rounds} round(s).`,
            `*Floors cleared:* ${run.cleared}`,
            `*Earned:* ${economy.formatAmount(run.gold)} | *Points:* ${run.points}`
          ].join('\n')
        );
        return;
      }

      const floorReward = Math.max(
        1,
        Math.floor(run.dungeon.reward / DUNGEON_FLOORS) + randomInt(0, 20)
      );
      const floorPoints = Math.max(1, Math.floor(run.dungeon.xp / DUNGEON_FLOORS));
      economy.add(userJid, floorReward);
      userModel.addPoints(userJid, floorPoints);
      run.cleared = run.floor;
      run.gold += floorReward;
      run.points += floorPoints;

      await replies.plainReply(
        activeSock,
        activeMsg,
        activeSender,
        [
          `✓ Defeated ${run.enemy.name} in ${fight.rounds} round(s)!`,
          `*Floor reward:* ${economy.formatAmount(floorReward)} | *Points:* ${floorPoints}`
        ].join('\n')
      );

      if (run.floor >= DUNGEON_FLOORS) {
        progressChallenge(userJid, 'dungeon_clear');
        await replies.plainReply(
          activeSock,
          activeMsg,
          activeSender,
          [
            `✓ You cleared *${run.dungeon.name}*!`,
            `*Total reward:* ${economy.formatAmount(run.gold)} | *Points:* ${run.points}`
          ].join('\n')
        );
        return;
      }

      run.floor += 1;
      run.enemy = dungeonEnemyAt(run, run.floor);
      await sendDungeonFloorPrompt(activeSock, activeMsg, activeSender, userJid, run);
    },
    onCancel: async ({ sock: activeSock, msg: activeMsg, sender: activeSender }: any) => {
      await replies.plainReply(activeSock, activeMsg, activeSender, dungeonLeaveText(run));
    }
  });

  const body = [
    `*${run.dungeon.name} — Floor ${run.floor}/${DUNGEON_FLOORS}*`,
    '',
    `*You:* Attack ${stats.attack} | Defense ${stats.defense} | HP ${playerHealth(user, stats)}/${stats.maxHealth}`,
    `*${enemy.name}:* Attack ${enemy.attack} | Defense ${enemy.defense} | HP ${enemy.hp}/${enemy.maxHp}`,
    '',
    `*Cleared:* ${run.cleared} | *Earned:* ${economy.formatAmount(run.gold)} | *Points:* ${run.points}`
  ].join('\n');

  return confirmations.prompt(sock, msg, sender, {
    body,
    footer: 'Fight this enemy?',
    confirmText: 'Fight',
    cancelText: 'Leave',
    token
  });
}

function findShopItem(query: string): any | null {
  const value = query.toLowerCase();
  return SHOP.find((item) => item.id.toLowerCase() === value || item.name.toLowerCase() === value)
    || SHOP.find((item) => item.name.toLowerCase().includes(value))
    || null;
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

const walletCommand: CommandDefinition = {
  name: 'wallet',
  category: 'Adventure',
  description: 'Show your wallet balance',
  usage: 'wallet',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Your wallet:* ${economy.formatAmount(user.wallet)}`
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
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ Your next daily reward is in ${economy.formatDuration(wait - (now - user.lastDaily))}.`
      );
    }

    const streak = now - user.lastDaily <= wait * 2 ? user.dailyStreak + 1 : 1;
    const reward = 100 + streak * 20 + randomInt(0, 50);
    const xpReward = 20 + streak * 5 + randomInt(0, 10);

    economy.update(ctx.userJid, {
      wallet: user.wallet + reward,
      lastDaily: now,
      dailyStreak: streak
    });
    userModel.addPoints(ctx.userJid, xpReward);

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `*Today's reward:* +${economy.formatAmount(reward)} +${xpReward}xp`,
        `*Streak:* ${streak} ${streak === 1 ? 'day' : 'days'}`,
        '',
        `*Wallet Balance:* ${economy.formatAmount(user.wallet + reward)}`
      ].join('\n')
    );
  }
};

const dailychallengeCommand: CommandDefinition = {
  name: 'dailychallenge',
  category: 'Adventure',
  description: 'Get and complete a daily challenge for a reward',
  usage: 'dailychallenge',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const now = Date.now();
    const wait = 24 * 60 * 60 * 1000;

    if (user.dailyChallenge && typeof user.dailyChallenge === 'object' && user.dailyChallenge.id) {
      const current = user.dailyChallenge;
      const definition = challengeDefinition(current.id);
      const description = current.description || definition?.description || 'Daily challenge';
      const target = Math.max(1, Math.floor(Number(current.target) || definition?.target || 1));
      const progress = Math.max(0, Math.floor(Number(current.progress) || 0));
      const reward = Math.max(1, Math.floor(Number(current.reward) || definition?.reward || 150));
      const xp = Math.max(1, Math.floor(Number(current.xp) || Number(definition?.xp) || 1));

      if (progress < target) {
        return replies.rawReply(
          ctx.sock,
          ctx.msg,
          ctx.sender,
          [
            `*Daily challenge:* ${description}`,
            `Progress: ${progress}/${target}`,
            `*Reward:* +${economy.formatAmount(reward)} +${xp}xp`,
            '',
            'Complete it, then use /dailychallenge again to claim.'
          ].join('\n')
        );
      }

      economy.update(ctx.userJid, {
        wallet: user.wallet + reward,
        lastChallenge: now,
        dailyChallenge: null
      });
      userModel.addPoints(ctx.userJid, xp);

      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        [
          `✓ *Challenge complete:* ${description}`,
          '',
          `*Reward:* +${economy.formatAmount(reward)} +${xp}xp`
        ].join('\n')
      );
    }

    if (now - user.lastChallenge < wait) {
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ Your next challenge is in ${economy.formatDuration(wait - (now - user.lastChallenge))}.`
      );
    }

    if (!CHALLENGES.length) {
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        replies.invalidInput('No daily challenges are configured right now.')
      );
    }

    const challenge = pick(CHALLENGES);
    const challengeXp = Math.max(1, Math.floor(Number(challenge.xp) || 1));
    economy.update(ctx.userJid, {
      dailyChallenge: {
        id: challenge.id,
        description: challenge.description,
        target: challenge.target,
        progress: 0,
        reward: challenge.reward,
        xp: challengeXp,
        assignedAt: now
      }
    });

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `*Daily challenge:* ${challenge.description}`,
        `Progress: 0/${challenge.target}`,
        `*Reward:* +${economy.formatAmount(challenge.reward)} +${challengeXp}xp`,
        '',
        'Complete it, then use /dailychallenge again to claim.'
      ].join('\n')
    );
  }
};

const workCommand: CommandDefinition = {
  name: 'work',
  category: 'Adventure',
  description: 'Work a job for gold',
  usage: 'work',
  handler: async (ctx) => {
    if (cooldown(ctx, 'work', 60 * 60 * 1000)) return;

    const job = pick(JOBS);
    const reward = randomInt(job.min, job.max);
    economy.add(ctx.userJid, reward);
    progressChallenge(ctx.userJid, 'work');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ You worked as a *${job.name}* and earned *${economy.formatAmount(reward)}*.`
    );
  }
};

const rouletteCommand: CommandDefinition = {
  name: 'roulette',
  category: 'Adventure',
  description: 'Bet on red, black, or green',
  usage: 'roulette <amount> <color>',
  handler: async (ctx) => {
    const amount = requireBet(ctx, 'roulette <amount> <color>');
    if (!amount) return;

    const color = (ctx.args[1] || '').toLowerCase();

    if (!['red', 'black', 'green'].includes(color)) {
      return missing(ctx, 'roulette <amount> <color>');
    }

    if (cooldown(ctx, 'roulette', 30 * 1000)) return;
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough gold.');

    const red = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    const spin = randomInt(0, 36);
    const result = spin === 0 ? 'green' : red.has(spin) ? 'red' : 'black';

    if (result === color) {
      const multiplier = color === 'green' ? 14 : 2;
      economy.add(ctx.userJid, amount * multiplier);
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `*Spin:* ${spin} (${result})\n✓ You won ${economy.formatAmount(amount * (multiplier - 1))}.`
      );
    }

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `*Spin:* ${spin} (${result})\n✗ You lost ${economy.formatAmount(amount)}.`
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
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough gold.');

    const player = [drawCard(), drawCard()];
    const dealer = [drawCard(), drawCard()];

    while (handValue(dealer) < 17) dealer.push(drawCard());

    const playerTotal = handValue(player);
    const dealerTotal = handValue(dealer);
    const lines = [
      `*You:* ${handText(player)} (${playerTotal})`,
      `*Dealer:* ${handText(dealer)} (${dealerTotal})`
    ];
    const table = `${lines.join('\n')}\n\n`;

    if (playerTotal > 21) {
      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, `${table}You lost ${economy.formatAmount(amount)}.`);
    }

    if (dealerTotal > 21 || playerTotal > dealerTotal) {
      economy.add(ctx.userJid, amount * 2);
      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, `${table}You won ${economy.formatAmount(amount)}.`);
    }

    if (playerTotal === dealerTotal) {
      economy.add(ctx.userJid, amount);
      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, `${table}Push. Your bet was returned.`);
    }

    return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, `${table}You lost ${economy.formatAmount(amount)}.`);
  }
};

const arenaCommand: CommandDefinition = {
  name: 'arena',
  category: 'Adventure',
  description: 'Challenge another player in the arena',
  usage: 'arena @mention',
  handler: async (ctx) => {
    const target = targetFromArgs(ctx, 0);

    if (!target) return missing(ctx, 'arena @mention');

    if (groupHelpers.normalizeJid(target) === groupHelpers.normalizeJid(ctx.userJid)) {
      return failed(ctx, 'You cannot challenge yourself.');
    }

    if (cooldown(ctx, 'arena', 30 * 60 * 1000)) return;

    const fight = resolveArenaFight(ctx.userJid, target);
    const attackerName = userModel.getDisplayName(ctx.userJid);
    const defenderName = userModel.getDisplayName(target);
    const winnerJid = fight.attackerWins ? ctx.userJid : target;
    const loserJid = fight.attackerWins ? target : ctx.userJid;
    const winnerName = fight.attackerWins ? attackerName : defenderName;
    const loserName = fight.attackerWins ? defenderName : attackerName;
    const winnerStats = fight.attackerWins ? fight.attackerStats : fight.defenderStats;
    const loserStats = fight.attackerWins ? fight.defenderStats : fight.attackerStats;
    const rounds = fight.attackerWins ? fight.attackerRounds : fight.defenderRounds;
    const reward = 120 + Math.max(1, Math.floor(loserStats.level)) * 10 + randomInt(0, 40);
    const points = 10 + Math.max(1, Math.floor(loserStats.level)) * 2;

    economy.add(winnerJid, reward);
    userModel.addPoints(winnerJid, points);
    progressChallenge(winnerJid, 'arena_win');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      [
        `⚔️ *Arena — ${attackerName} vs ${defenderName}*`,
        '',
        `*${attackerName}:* Attack ${fight.attackerStats.attack} | Defense ${fight.attackerStats.defense} | HP ${fight.attackerHealth}/${fight.attackerStats.maxHealth} | Lv. ${fight.attackerStats.level}`,
        `*${defenderName}:* Attack ${fight.defenderStats.attack} | Defense ${fight.defenderStats.defense} | HP ${fight.defenderHealth}/${fight.defenderStats.maxHealth} | Lv. ${fight.defenderStats.level}`,
        '',
        `✓ *${winnerName}* defeated *${loserName}* in ${rounds} round(s)!`,
        `*Reward:* ${economy.formatAmount(reward)} | *Points:* ${points}xp`
      ].join('\n')
    );
  }
};

const dungeonCommand: CommandDefinition = {
  name: 'dungeon',
  category: 'Adventure',
  description: 'Explore a dungeon floor by floor',
  usage: 'dungeon',
  handler: async (ctx) => {
    const remaining = economy.cooldownRemaining(ctx.userJid, 'dungeon');

    if (remaining > 0) {
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `⏳ You can enter the dungeon again in ${economy.formatDuration(remaining)}.`
      );
    }

    const dungeon = pick(DUNGEONS);
    const run = {
      dungeon,
      floor: 1,
      enemy: null,
      enemyPool: [],
      enemyStart: 0,
      cleared: 0,
      gold: 0,
      points: 0,
      started: false
    };

    return sendDungeonStartPrompt(ctx.sock, ctx.msg, ctx.sender, ctx.userJid, run);
  }
};

const fishCommand: CommandDefinition = {
  name: 'fish',
  category: 'Adventure',
  description: 'Go fishing for items',
  usage: 'fish',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const hasNet = economy.itemCount(ctx.userJid, 'fishing_net') > 0;
    const hasRod = economy.itemCount(ctx.userJid, 'fishing_rod') > 0;
    const bait = economy.itemCount(ctx.userJid, 'fishing_bait');
    let method = '';

    if (hasNet) {
      method = 'net';
    } else if (hasRod && bait > 0) {
      method = 'rod';
    } else if (hasRod) {
      return failed(ctx, 'You need Fishing Bait to fish with your rod, or a Fishing Net.');
    } else {
      return failed(ctx, 'You need a Fishing Rod and Fishing Bait, or a Fishing Net, to fish.');
    }

    if (cooldown(ctx, 'fish', 2 * 60 * 1000)) return;

    if (method === 'rod') economy.removeItem(ctx.userJid, 'fishing_bait', 1);

    const catchItem = pick(FISH);
    economy.addItem(ctx.userJid, `fish:${catchItem.name}`);
    progressChallenge(ctx.userJid, 'fish');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🎣 You caught a ${catchItem.name} (${catchItem.rarity}).\n*Sell value:* ${economy.formatAmount(catchItem.value)}`
    );
  }
};

const huntCommand: CommandDefinition = {
  name: 'hunt',
  category: 'Adventure',
  description: 'Hunt for animals',
  usage: 'hunt',
  handler: async (ctx) => {
    if (economy.itemCount(ctx.userJid, 'hunting_bow') <= 0) {
      return failed(ctx, 'You need a Hunting Bow to hunt.');
    }

    if (cooldown(ctx, 'hunt', 3 * 60 * 1000)) return;

    const animal = pick(ANIMALS);
    economy.addItem(ctx.userJid, `animal:${animal.name}`);
    progressChallenge(ctx.userJid, 'hunt');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `🏹 You hunted a ${animal.name} (${animal.rarity}).\n*Sell value:* ${economy.formatAmount(animal.value)}`
    );
  }
};

const mineCommand: CommandDefinition = {
  name: 'mine',
  category: 'Adventure',
  description: 'Mine for ores',
  usage: 'mine',
  handler: async (ctx) => {
    if (economy.itemCount(ctx.userJid, 'pickaxe') <= 0) {
      return failed(ctx, 'You need a Pickaxe to mine.');
    }

    if (cooldown(ctx, 'mine', 2 * 60 * 1000)) return;

    const ore = pick(ORES);
    economy.addItem(ctx.userJid, `ore:${ore.name}`);
    progressChallenge(ctx.userJid, 'mine');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `⛏️ You mined ${ore.name} (${ore.rarity}).\n*Sell value:* ${economy.formatAmount(ore.value)}`
    );
  }
};

const treasureCommand: CommandDefinition = {
  name: 'treasure',
  category: 'Adventure',
  description: 'Search for treasure',
  usage: 'treasure',
  handler: async (ctx) => {
    if (economy.itemCount(ctx.userJid, 'shovel') <= 0) {
      return rawFailed(ctx, 'You need a Shovel to search for treasure.');
    }

    if (cooldown(ctx, 'treasure', 6 * 60 * 60 * 1000)) return;

    const treasure = pick(TREASURES);
    economy.add(ctx.userJid, treasure.value);
    economy.addItem(ctx.userJid, `treasure:${treasure.name}`);
    progressChallenge(ctx.userJid, 'treasure');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ You found a ${treasure.name} (${treasure.rarity})!\n*Value:* ${economy.formatAmount(treasure.value)}`
    );
  }
};

const buyCommand: CommandDefinition = {
  name: 'buy',
  category: 'Adventure',
  description: 'Buy an item from the shop',
  usage: 'buy <item> [quantity]',
  handler: async (ctx) => {
    const { query, quantity } = parseBuySell(ctx);
    if (!query) return rawMissing(ctx, 'buy <item> [quantity]');

    const item = findShopItem(query);

    if (!item) return rawFailed(ctx, 'I could not find that item in the shop.');

    const amount = quantity;
    const price = item.price * amount;
    const user = economy.get(ctx.userJid);

    if (user.wallet < price) {
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✗ You need ${economy.formatAmount(price)} but only have ${economy.formatAmount(user.wallet)}.`
      );
    }

    economy.spend(ctx.userJid, price);
    economy.addItem(ctx.userJid, item.id, amount);
    progressChallenge(ctx.userJid, 'buy', amount);

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Bought ${amount}x ${item.name} for ${economy.formatAmount(price)}.`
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
    if (!query) return rawMissing(ctx, 'sell <item> [quantity]');

    const map = catalog();
    const match = [...map.entries()].find(([id, entry]) => {
      const value = query.toLowerCase();
      return id.toLowerCase() === value || entry.name.toLowerCase() === value || entry.name.toLowerCase().includes(value);
    });

    if (!match) return rawFailed(ctx, 'I could not find that item in your inventory.');

    const [id, entry] = match;

    if (!economy.removeItem(ctx.userJid, id, quantity)) {
      return rawFailed(ctx, 'You do not have that many of that item.');
    }

    const total = entry.sell * quantity;
    economy.add(ctx.userJid, total);
    progressChallenge(ctx.userJid, 'sell', quantity);

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Sold ${quantity}x ${entry.name} for ${economy.formatAmount(total)}.`
    );
  }
};

const shopCommand: CommandDefinition = {
  name: 'shop',
  category: 'Adventure',
  description: 'Show the shop',
  usage: 'shop',
  handler: async (ctx) => {
    const categories: any[] = [];
    const orderedItems: any[] = [];
    let number = 0;

    for (const category of SHOP_CATEGORIES) {
      const items = SHOP.filter((item) => item.category === category);
      if (!items.length) continue;

      categories.push({
        name: category,
        items: items.map((item) => {
          number += 1;
          orderedItems.push(item);
          return {
            number,
            name: item.name,
            description: item.description,
            price: economy.formatAmount(item.price)
          };
        })
      });
    }

    const user = economy.get(ctx.userJid);
    let png: Buffer;

    try {
      png = await economyCards.renderShopCardPng({
        owner: userModel.getDisplayName(ctx.userJid),
        wallet: economy.formatAmount(user.wallet),
        prefix: config.prefix,
        categories
      });
    } catch (err) {
      console.error('Shop card render failed:', (err as Error).message);
      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const sent = await ctx.sock.sendMessage(ctx.sender, { image: png }, { quoted: ctx.msg });

    if (sent?.key?.id) {
      adventureReplyState.registerShopMessage(
        sent.key.id,
        ctx.sender,
        orderedItems.map((item) => item.id)
      );
    }

    return sent;
  }
};

const inventoryCommand: CommandDefinition = {
  name: 'inventory',
  category: 'Adventure',
  description: 'Show your inventory',
  usage: 'inventory',
  handler: async (ctx) => {
    const user = economy.get(ctx.userJid);
    const map = catalog();
    const entries = Object.entries(user.inventory)
      .filter(([, count]) => Number(count) > 0);
    const orderedIds: string[] = [];
    const items = entries.map(([id, count], index) => {
      orderedIds.push(id);
      const entry = map.get(id);
      return {
        number: index + 1,
        name: entry?.name || id,
        count: Number(count) || 0,
        sell: entry && typeof entry.sell === 'number' ? entry.sell : 0
      };
    });

    let png: Buffer;

    try {
      png = await economyCards.renderInventoryCardPng({
        owner: userModel.getDisplayName(ctx.userJid),
        prefix: config.prefix,
        items
      });
    } catch (err) {
      console.error('Inventory card render failed:', (err as Error).message);
      return replies.rawReply(ctx.sock, ctx.msg, ctx.sender, replies.unavailable());
    }

    const sent = await ctx.sock.sendMessage(ctx.sender, { image: png }, { quoted: ctx.msg });

    if (sent?.key?.id && orderedIds.length) {
      adventureReplyState.registerInventoryMessage(
        sent.key.id,
        ctx.sender,
        ctx.userJid,
        orderedIds
      );
    }

    return sent;
  }
};

const useCommand: CommandDefinition = {
  name: 'use',
  category: 'Adventure',
  description: 'Use a consumable item',
  usage: 'use <item>',
  handler: async (ctx) => {
    const query = ctx.args.join(' ').trim();
    if (!query) return missing(ctx, 'use health potion');

    const item = findShopItem(query) || catalog().get(query.toLowerCase());

    if (!item || !item.type || !item.heal) return failed(ctx, 'That item cannot be used.');

    const user = economy.get(ctx.userJid);
    if (economy.itemCount(ctx.userJid, item.id) <= 0) return failed(ctx, `You do not have ${item.name}.`);

    const max = economy.maxHealth(user);
    if (user.health >= max) {
      return replies.rawReply(
        ctx.sock,
        ctx.msg,
        ctx.sender,
        `✗ Health is already full (${user.health}/${max}).`
      );
    }

    if (!economy.removeItem(ctx.userJid, item.id, 1)) return failed(ctx, `You do not have ${item.name}.`);

    const healed = Math.min(Number(item.heal) || 100, max - user.health);
    const newHealth = user.health + healed;
    economy.update(ctx.userJid, {
      health: newHealth,
      ...(newHealth >= max ? { lastDamageAt: 0 } : {})
    });
    if (item.id === 'health_potion') progressChallenge(ctx.userJid, 'use_potion');

    return replies.rawReply(
      ctx.sock,
      ctx.msg,
      ctx.sender,
      `✓ Used ${item.name}. Health: ${newHealth}/${max}`
    );
  }
};

const giftCommand: CommandDefinition = {
  name: 'gift',
  category: 'Adventure',
  description: 'Gift gold to another user',
  usage: GIFT_USAGE,
  handler: async (ctx) => {
    const target = groupHelpers.mentionedJids(ctx.msg)[0] || null;
    const user = economy.get(ctx.userJid);
    const amount = economy.parseAmount(ctx.args[0], user);

    if (!target) return missing(ctx, GIFT_USAGE);
    if (!amount) return missing(ctx, GIFT_USAGE);
    if (groupHelpers.normalizeJid(target) === groupHelpers.normalizeJid(ctx.userJid)) {
      return failed(ctx, 'You cannot gift gold to yourself.');
    }
    if (!economy.spend(ctx.userJid, amount)) return failed(ctx, 'You do not have enough gold.');

    economy.add(target, amount);

    const senderNumber = await senderPhoneNumber(ctx);
    try {
      await ctx.sock.sendMessage(target, {
        text: `✓ You received *${economy.formatAmount(amount)}* from +${senderNumber}`,
        raw: true
      });
    } catch (err) {
      console.error('Gift notification failed:', (err as Error).message);
    }

    const targetNumber = groupHelpers.jidToNumber(target);

    return ctx.sock.sendMessage(
      ctx.sender,
      {
        text: `✓ Successfully gifted *${economy.formatAmount(amount)}* to @${targetNumber}`,
        raw: true,
        mentions: [target]
      },
      { quoted: ctx.msg }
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
  walletCommand,
  blackjackCommand,
  buyCommand,
  dailyCommand,
  dailychallengeCommand,
  dungeonCommand,
  fishCommand,
  giftCommand,
  huntCommand,
  inventoryCommand,
  mineCommand,
  tiersCommand,
  rouletteCommand,
  sellCommand,
  shopCommand,
  treasureCommand,
  useCommand,
  workCommand,
  arenaCommand
];

export {};
