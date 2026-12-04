const ai = require('../aiCommands');

module.exports = [
  {
    name: 'ask',
    category: 'AI',
    description: 'Ask the AI a question',
    usage: 'ask <question>',
    order: 1,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      ai.ask(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'story',
    aliases: ['write'],
    category: 'AI',
    description: 'Generate a short story',
    usage: 'story <prompt>',
    order: 2,
    handler: ({ sock, msg, sender, userJid, fullText }) =>
      ai.story(sock, msg, sender, userJid, fullText)
  },
  {
    name: 'mood',
    aliases: ['personality', 'tone'],
    category: 'AI',
    description: 'Set the group AI mood',
    usage: 'mood <roast|chill>',
    order: 3,
    handler: ({ sock, msg, sender, userJid, args }) =>
      ai.mood(sock, msg, sender, userJid, args)
  }
];
