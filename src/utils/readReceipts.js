async function markMessageRead(sock, key) {
  if (!sock || !key?.remoteJid || !key.id || key.fromMe) return false;

  if (typeof sock.readMessages === 'function') {
    try {
      await sock.readMessages([key]);
      return true;
    } catch (err) {
      // Fall back to a direct receipt below.
    }
  }

  if (typeof sock.sendReceipt === 'function') {
    try {
      await sock.sendReceipt(key.remoteJid, key.participant, [key.id], 'read');
      return true;
    } catch (err) {
      // Read receipts are best-effort.
    }
  }

  return false;
}

module.exports = { markMessageRead };
