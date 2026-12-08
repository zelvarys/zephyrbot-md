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

    let status = 'Unknown';
    if (responseTime !== null) {
      status = 'Excellent';
      if (responseTime > 1000) status = 'Slow';
      else if (responseTime > 500) status = 'Moderate';
      else if (responseTime > 200) status = 'Good';
    }

    await sock.sendMessage(sender, {
      text: formatter.panel('ping', {
        fields: {
          Ping: responseTime === null ? 'N/A' : `${responseTime}ms`,
          Status: status
        }
      })
    }, { quoted: msg });
  } catch (err) {
    console.error('Ping command error:', (err as Error).message);
    await sock.sendMessage(sender, {
      text: '❌ Could not measure response time.'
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
    host: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    type: os.type(),
    cpuCores: os.cpus()?.length || 'Unknown',
    memory,
    storage,
    load,
    hostUptimeSeconds: Math.floor(os.uptime()),
    nodeVersion: process.version,
    v8Version: process.versions.v8,
    processUptimeSeconds: Math.floor(process.uptime())
  };
}

async function stats(sock, sender) {
  const bot = global.botInstance;

  if (!bot) {
    return sock.sendMessage(sender, {
      text: '📊 Bot statistics temporarily unavailable.'
    });
  }

  const s = bot.stats;
  const uptimeMs = Date.now() - s.startTime;
  const sys = collectSystemInfo();

  const body = [
    '*SYSTEM*',
    `*Host:* ${sys.host}`,
    `*Platform:* ${sys.platform} ${sys.arch}`,
    `*OS:* ${sys.type}`,
    `*CPU:* ${sys.cpuCores} cores`,
    `*Memory:* ${sys.memory}`,
    `*Storage:* ${sys.storage}`,
    `*Load:* ${sys.load}`,
    `*Host Uptime:* ${formatUptime(sys.hostUptimeSeconds * 1000)}`,
    `*Node.js:* ${sys.nodeVersion}`,
    `*V8 Engine:* ${sys.v8Version}`,
    '*Environment:* Termux',
    `*Process Uptime:* ${formatUptime(sys.processUptimeSeconds * 1000)}`,
    '',
    '*ACTIVITY*',
    `*Messages:* ${s.messagesReceived}`,
    `*Commands Executed:* ${s.commandsExecuted}`,
    `*Games Played:* ${s.gamesPlayed}`,
    `*Groups Joined:* ${Object.keys(global.groupData).length}`,
    `*Uptime:* ${formatUptime(uptimeMs)}`,
    '',
    '*STATUS*',
    `*Status:* ${bot.isConnected ? 'Connected ✅' : 'Disconnected ❌'}`,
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

async function ownerInfo(sock, msg, sender) {
  const body = [
    '*CAREER*',
    '• Backend Developer',
    '• Machine Learning Enthusiast',
    '• Bot Developer',
    '• Automation Expert',
    '',
    '*SKILLS*',
    '• JavaScript/Node.js',
    '• Python',
    '• Machine Learning',
    '• API Development',
    '• Database Management'
  ].join('\n');

  const phone = config.ownerNumber
    ? `+${String(config.ownerNumber).replace(/\D/g, '')}`
    : undefined;

  const text = formatter.panel('owner', {
    label: 'INFO',
    fields: {
      Name: config.ownerName,
      Nickname: config.ownerNickname,
      Phone: phone,
      Country: config.ownerCountry,
      WhatsApp: phone,
      Email: config.ownerEmail,
      Github: config.ownerGithub
    },
    body,
    description: 'Developer contact information.'
  });

  await sock.sendMessage(sender, { text }, { quoted: msg });
}

module.exports = {
  ping,
  stats,
  ownerInfo
};
export {};
