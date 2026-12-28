const duoGames = require('./duoGames');
const lobbyGames = require('./lobbyGames');
const replies = require('../../utils/replyHelpers');
const config = require('../../config');

async function bombshell(sock, msg, sender, userJid) {
  return lobbyGames.bombshell(sock, msg, sender, userJid);
}

async function cluster(sock, msg, sender, userJid) {
  return lobbyGames.cluster(sock, msg, sender, userJid);
}

async function wordchain(sock, msg, sender, userJid) {
  return lobbyGames.wordchain(sock, msg, sender, userJid);
}

async function tictactoe(sock, msg, sender, userJid, args) {
  if (!args.length) {
    return sock.sendMessage(sender, {
      text: replies.missingInput(
        ['ttt start @user', 'ttt bot', 'ttt end'],
        config.prefix,
        {
          command: 'tictactoe',
          description: 'Play tic-tac-toe against a friend or the bot.'
        }
      )
    }, { quoted: msg });
  }

  const action = args[0].toLowerCase();

  switch (action) {
    case 'start': return duoGames.start(sock, msg, sender, userJid, args);
    case 'bot':   return duoGames.startBot(sock, msg, sender, userJid);
    case 'end':   return duoGames.end(sock, msg, sender, userJid);
    default:
      return sock.sendMessage(sender, {
        text: replies.missingInput(
          ['ttt start @user', 'ttt bot', 'ttt end'],
          config.prefix,
          {
            command: 'tictactoe',
            description: 'Play tic-tac-toe against a friend or the bot.'
          }
        )
      }, { quoted: msg });
  }
}

module.exports = {
  bombshell,
  cluster,
  wordchain,
  tictactoe,
  tictactoeHandleReply: duoGames.handleReply,
  tictactoeOwnsReply: duoGames.ownsReply
};
export {};
