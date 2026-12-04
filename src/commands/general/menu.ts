const fs = require('fs');
const config = require('../../config');
const { buildMenu } = require('../../utils/menuBuilder');

module.exports = {
  name: 'menu',
  aliases: ['help', 'h'],
  category: 'General',
  description: 'Show all available commands',
  usage: 'menu',
  order: 0,
  handler: async ({ sock, msg, sender }) => {
    const text = buildMenu();

    try {
      if (fs.existsSync(config.botImagePath)) {
        const image = fs.readFileSync(config.botImagePath);
        await sock.sendMessage(sender, {
          image,
          mimetype: 'image/jpeg',
          caption: `✰ *${config.botName} MD* ✰`
        }, { quoted: msg });
      }
    } catch (err) {
      // The image is optional; the menu text is still sent below.
    }

    await sock.sendMessage(sender, { text }, { quoted: msg });
  }
};

export {};
