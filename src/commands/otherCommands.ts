const os = require('os');
const config = require('../config');
const formatter = require('../utils/commandFormat');
const { formatBytes, formatUptime } = require('../utils/formatHelpers');

function measurePing(sock) {
  return new Promise<number | null>((resolve) => {
    if (
      !sock ||
      typeof sock.query !== 'function' ||
      typeof sock.generateMessageTag !== 'function'
    ) {
      resolve(null);
      return;
    }

    const start = Date.now();
    const timer = setTimeout(() => resolve(null), 3000);

    sock.query({
      tag: 'iq',
      attrs: {
        id: sock.generateMessageTag(),
        to: '@s.whatsapp.net',
        type: 'get',
        xmlns: 'w:p'
      },
      content: [{ tag: 'ping', attrs: {} }]
    }).then(() => {
      clearTimeout(timer);
      resolve(Date.now() - start);
    }).catch(() => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

async function ping(sock, msg, sender) {
  try {
    const responseTime = await measurePing(sock);

    let rating = 'Unknown';
    if (responseTime !== null) {
      rating = 'Excellent';
      if (responseTime > 1000) rating = 'Slow';
      else if (responseTime > 500) rating = 'Moderate';
      else if (responseTime > 200) rating = 'Good';
    }

    const text = [
      formatter.title('ping'),
      '┌──>',
      `│ *Ping:* ${responseTime === null ? 'N/A' : `${responseTime}ms`}`,
      `│ *Rating:* ${rating}`,
      '└──────────>'
    ].join('\n');

    await sock.sendMessage(sender, { text, raw: true }, { quoted: msg });
  } catch (err) {
    console.error('Ping command error:', (err as Error).message);
    await sock.sendMessage(sender, {
      text: '✗ Could not measure response time.'
    }, { quoted: msg });
  }
}

function collectSystemInfo() {
  let storage = 'Unknown';

  try {
    const stats = require('fs').statfsSync(process.cwd());
    const total = stats.bsize * stats.blocks;
    const free = stats.bsize * stats.bfree;
    storage = `${formatBytes(total - free)} / ${formatBytes(total)} used`;
  } catch (err) {
    // Storage is optional on some platforms.
  }

  const memory = `${formatBytes(os.totalmem() - os.freemem())} / ${formatBytes(os.totalmem())} used`;
  const load = os.loadavg().map((value) => value.toFixed(2)).join(', ');

  return {
    platform: os.platform(),
    arch: os.arch(),
    type: os.type(),
    cpuCores: os.cpus()?.length || 'Unknown',
    memory,
    storage,
    load,
    nodeVersion: process.version,
    v8Version: process.versions.v8,
    processUptimeSeconds: Math.floor(process.uptime())
  };
}

async function stats(sock, sender) {
  const bot = global.botInstance;

  if (!bot) {
    return sock.sendMessage(sender, {
      text: '! Bot statistics temporarily unavailable.'
    });
  }

  const s = bot.stats;
  const uptimeMs = Date.now() - s.startTime;
  const sys = collectSystemInfo();

  const body = [
    `*Platform:* ${sys.platform} ${sys.arch}`,
    `*OS:* ${sys.type}`,
    `*CPU:* ${sys.cpuCores} cores`,
    `*Memory:* ${sys.memory}`,
    `*Storage:* ${sys.storage}`,
    `*Load:* ${sys.load}`,
    `*Node.js:* ${sys.nodeVersion}`,
    `*V8 Engine:* ${sys.v8Version}`,
    '*Environment:* Termux',
    `*Process Uptime:* ${formatUptime(sys.processUptimeSeconds * 1000)}`,
    '',
    `*Messages:* ${s.messagesReceived}`,
    `*Commands Executed:* ${s.commandsExecuted}`,
    `*Games Played:* ${s.gamesPlayed}`,
    `*Groups Joined:* ${Object.keys(global.groupData).length}`,
    `*Uptime:* ${formatUptime(uptimeMs)}`,
    '',
    `*Status:* ${bot.isConnected ? 'Connected ✓' : 'Disconnected ✗'}`,
    `*Online Since:* ${bot.onlineSince ? new Date(bot.onlineSince).toLocaleTimeString() : 'Offline'}`,
    `*PID:* ${process.pid}`
  ].join('\n');

  await sock.sendMessage(sender, {
    text: formatter.panel('stats', {
      fields: {
        Name: config.botName,
        Version: config.botVersion,
        Prefix: config.prefix,
        Mode: global.botMode
      },
      body,
      description: 'Runtime and activity statistics for the bot.'
    })
  });
}

const OWNER_PROFILE = {
  name: 'Osasan Olusola',
  nickname: 'Incognito',
  email: 'me.zelvarys@gmail.com',
  github: 'github.com/zelvarys'
};

async function ownerInfo(sock, msg, sender) {
  const phone = config.ownerNumber
    ? `+${String(config.ownerNumber).replace(/\D/g, '')}`
    : '';

  const text = [
    formatter.title('owner'),
    '',
    `*Name:* ${OWNER_PROFILE.name}`,
    `*Nickname:* ${OWNER_PROFILE.nickname}`,
    `*WhatsApp:* ${phone}`,
    `*Email:* ${OWNER_PROFILE.email}`,
    `*Github:* ${OWNER_PROFILE.github}`,
    '',
    '┌─ *Career*─>',
    '│• Backend Developer',
    '│• Machine Learning Enthusiast',
    '│• Bot Developer',
    '│• Automation Expert',
    '│• Cloud Engineer (pending..)',
    '└─────────────>',
    '┌─ *Skills* ─>',
    '│• JavaScript/Node.js',
    '│• Python',
    '│• Machine Learning',
    '│• API Development',
    '│• Database Management',
    '└─────────────>'
  ].join('\n');

  await sock.sendMessage(sender, { text, raw: true }, { quoted: msg });
}

module.exports = {
  ping,
  stats,
  ownerInfo
};
export {};
