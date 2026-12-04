import type { CommandContext, CommandDefinition } from '../../types/command';

const os = require('os');
const config = require('../../config');
const replies = require('../../utils/replyHelpers');

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours || days) parts.push(`${hours}h`);
  if (minutes || hours || days) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);

  return parts.join(' ');
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

const runtimeCommand: CommandDefinition = {
  name: 'runtime',
  category: 'General',
  description: 'Show how long the bot has been running',
  order: 30,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const stats: any = global.botStats || {};
    const startTime = stats.startTime ? new Date(stats.startTime) : null;
    const memory = process.memoryUsage();

    const lines = [
      `*Bot Runtime:* ${formatDuration(process.uptime())}`,
      `*Started:* ${startTime ? startTime.toISOString() : 'Unknown'}`,
      `*Version:* ${config.botVersion}`,
      `*Node:* ${process.version}`,
      `*Platform:* ${process.platform} ${process.arch}`,
      `*Memory (RSS):* ${formatBytes(memory.rss)}`,
      `*Messages:* ${stats.messagesReceived || 0}`,
      `*Commands:* ${stats.commandsExecuted || 0}`
    ];

    return replies.reply(sock, msg, sender, `*RUNTIME*\n${lines.join('\n')}`);
  }
};

const uptimeCommand: CommandDefinition = {
  name: 'uptime',
  category: 'General',
  description: 'Show host uptime and system information',
  order: 31,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const load = os.loadavg().map((value: number) => value.toFixed(2)).join(', ');

    const lines = [
      `*Host:* ${os.hostname()}`,
      `*System Uptime:* ${formatDuration(os.uptime())}`,
      `*OS:* ${os.platform()} ${os.release()}`,
      `*Architecture:* ${os.arch()}`,
      `*Memory:* ${formatBytes(os.freemem())} free of ${formatBytes(os.totalmem())}`,
      `*Load Average:* ${load}`
    ];

    return replies.reply(sock, msg, sender, `*UPTIME*\n${lines.join('\n')}`);
  }
};

const gcstatusCommand: CommandDefinition = {
  name: 'gcstatus',
  category: 'General',
  description: 'Show group information and settings',
  groupOnly: true,
  order: 32,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    let metadata;

    try {
      metadata = await sock.groupMetadata(sender);
    } catch (err) {
      metadata = global.groupData?.[sender] || null;
    }

    if (!metadata) {
      return replies.reply(sock, msg, sender, replies.unavailable());
    }

    const participants = metadata.participants || [];
    const admins = participants.filter(
      (participant: any) => participant.admin === 'admin' || participant.admin === 'superadmin'
    );
    const creation = metadata.creation
      ? new Date(metadata.creation * 1000).toISOString().slice(0, 10)
      : 'Unknown';

    const lines = [
      `*Name:* ${metadata.subject || 'Unknown'}`,
      `*Members:* ${participants.length}`,
      `*Admins:* ${admins.length}`,
      `*Created:* ${creation}`,
      `*Announce Only:* ${metadata.announce ? 'Yes' : 'No'}`,
      `*Locked:* ${metadata.restrict ? 'Yes' : 'No'}`,
      `*Description:* ${(metadata.desc || 'None').slice(0, 500)}`
    ];

    return replies.reply(sock, msg, sender, `*GROUP STATUS*\n${lines.join('\n')}`);
  }
};

module.exports = [runtimeCommand, uptimeCommand, gcstatusCommand];
