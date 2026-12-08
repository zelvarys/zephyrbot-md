const fs = require('fs');
const path = require('path');

const LOCK_PATH = path.join(process.cwd(), 'data', 'bot.lock');

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;

  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function readLockPid(): number {
  try {
    const data = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
    return Number(data?.pid) || 0;
  } catch {
    return 0;
  }
}

function acquireInstanceLock(): boolean {
  fs.mkdirSync(path.dirname(LOCK_PATH), { recursive: true });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(LOCK_PATH, 'wx');
      fs.writeFileSync(fd, JSON.stringify({
        pid: process.pid,
        startedAt: new Date().toISOString()
      }));
      fs.closeSync(fd);

      process.once('exit', releaseInstanceLock);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;

      const pid = readLockPid();

      if (pid === process.pid) return true;

      if (isProcessAlive(pid)) {
        console.error(`❌ Another bot instance is already running (PID ${pid}).`);
        console.error('Stop it before starting another instance.');
        return false;
      }

      try {
        fs.unlinkSync(LOCK_PATH);
      } catch {}
    }
  }

  console.error('❌ Could not acquire the bot instance lock.');
  return false;
}

function releaseInstanceLock(): void {
  try {
    const pid = readLockPid();
    if (pid === process.pid) fs.unlinkSync(LOCK_PATH);
  } catch {}
}

module.exports = {
  acquireInstanceLock,
  releaseInstanceLock
};
export {};
