const fs = require('fs');
const config = require('../../config');
const { buildMenu } = require('../../utils/menuBuilder');

module.exports = {
  name: 'menu',
  aliases: ['help'],
  category: 'General',
  description: 'Show all available commands',
  usage: 'menu',
  order: 0,
  handler: async ({ sock, msg, sender }) => {
    const text = buildMenu();

    try {
      if (fs.existsSync(config.botImagePath)) {
        const image = fs.readFileSync(config.botImagePath);
        return await sock.sendMessage(sender, {
          image,
          mimetype: 'image/jpeg',
          caption: text,
          raw: true
        }, { quoted: msg });
      }
    } catch (err) {
      // Fall back to the text menu if the image cannot be sent.
    }

    return sock.sendMessage(sender, { text, raw: true }, { quoted: msg });
  }
};

export {};
