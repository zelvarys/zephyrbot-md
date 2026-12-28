const config = require('../config');
const formatter = require('./commandFormat');
const jid = require('./jidHelpers');

const GAME_INFO = {
  bombshell: {
    name: 'BOMBSHELL',
    description: 'Turn-based word game. Each turn you get a pair of letters and must reply with a valid English word that starts with the first and ends with the second. Miss the 20-second window or break the rule and you are out. Last one standing wins.'
  },
  cluster: {
    name: 'CLUSTER',
    description: 'Turn-based word game. Each turn one player gets a consonant cluster and must reply with a valid English word that either starts with it or ends with it. Miss the 20-second window or give a bad word and you are out. Last one standing wins.'
  },
  wordchain: {
    name: 'WORDCHAIN',
    description: 'Turn-based word chain. Each turn a player must reply with a valid English word that starts with the last letter of the previous word. Miss the 20-second window, use a word already played, or break the rule and you are out. Last one standing wins.'
  }
};

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createLobby(sender, gameType, host, gameModule) {
  const now = Date.now();

  return {
    chatJid: sender,
    gameType,
    host,
    players: [host],
    minPlayers: gameModule.minPlayers || config.lobbySettings.minPlayers,
    maxPlayers: gameModule.maxPlayers || config.lobbySettings.maxPlayers,
    state: 'waiting',
    deadline: now + config.lobbySettings.joinWindowMs,
    lobbyMessageId: null,
    lastLobbyMessageId: null,
    startedAt: null,
    gameState: null,
    gameModule,
    turnTimeout: null,
    turnToken: 0
  };
}

function buildLobbyText(lobby) {
  const info = GAME_INFO[lobby.gameType] || { name: lobby.gameType, description: '' };
  const secondsLeft = Math.max(0, Math.ceil((lobby.deadline - Date.now()) / 1000));

  const list = lobby.players.length === 0
    ? '  (no players yet)'
    : lobby.players.map((p, i) => `  ${i + 1}. @${jid.jidToIdentifier(p)}`).join('\n');

  return `*LOBBY OPEN*

${info.description}

Players: ${lobby.players.length}/${lobby.maxPlayers}
Minimum to start: ${lobby.minPlayers}
Closes in: ${secondsLeft}s

${list}

> Reply *join* to enter
> Reply *leave* to exit
> Host: reply *start* to begin early
> Host: reply *cancel* to abort`;
}

async function postLobby(sock, sender, lobby) {
  const text = buildLobbyText(lobby);
  const mentions = lobby.players.slice();

  const sent = await sock.sendMessage(sender, { text, mentions });

  if (sent && sent.key && sent.key.id) {
    if (!lobby.lobbyMessageId) lobby.lobbyMessageId = sent.key.id;
    lobby.lastLobbyMessageId = sent.key.id;
  }
}

async function postJoinUpdate(sock, sender, lobby) {
  const secondsLeft = Math.max(0, Math.ceil((lobby.deadline - Date.now()) / 1000));

  const list = lobby.players.length === 0
    ? '  (no players yet)'
    : lobby.players.map((p, i) => `  ${i + 1}. @${jid.jidToIdentifier(p)}`).join('\n');

  const text = `*LOBBY*
Players: ${lobby.players.length}/${lobby.maxPlayers}
Minimum to start: ${lobby.minPlayers}
Closes in: ${secondsLeft}s

${list}`;

  const mentions = lobby.players.slice();

  const sent = await sock.sendMessage(sender, { text, mentions, raw: true });

  if (sent && sent.key && sent.key.id) {
    lobby.lastLobbyMessageId = sent.key.id;
  }
}

async function postLeaveUpdate(sock, sender, lobby, leaverJid) {
  const secondsLeft = Math.max(0, Math.ceil((lobby.deadline - Date.now()) / 1000));

  const list = lobby.players.length === 0
    ? '  (no players yet)'
    : lobby.players.map((p, i) => `  ${i + 1}. @${jid.jidToIdentifier(p)}`).join('\n');

  const text = `@${jid.jidToIdentifier(leaverJid)} left.

*LOBBY*
Players: ${lobby.players.length}/${lobby.maxPlayers}
Minimum to start: ${lobby.minPlayers}
Closes in: ${secondsLeft}s

${list}`;

  const mentions = [leaverJid, ...lobby.players];

  const sent = await sock.sendMessage(sender, { text, mentions, raw: true });

  if (sent && sent.key && sent.key.id) {
    lobby.lastLobbyMessageId = sent.key.id;
  }
}

async function startGame(sock, sender, lobby) {
  // The state flip must happen before any await so a concurrent caller
  // (auto-start on join, prune interval, host reply) sees a non-waiting
  // lobby and bails out immediately. Without this, two callers can both
  // pass the check and start the game twice.
  if (lobby.state !== 'waiting') return;
  lobby.state = 'running';
  lobby.startedAt = Date.now();
  lobby.turnToken = 0;

  const shuffled = shuffle(lobby.players);
  lobby.players = shuffled;

  const init = lobby.gameModule.startGame(shuffled);

  const sent = await sock.sendMessage(sender, {
    text: init.text,
    mentions: init.mentions || shuffled
  });

  if (sent && sent.key && sent.key.id) {
    lobby.gameState = init.state;
    lobby.gameState.gameMessageId = sent.key.id;
    lobby.gameState.lastMessageId = sent.key.id;
  }

  scheduleTurnTimeout(sock, sender, lobby);
}

async function handleGameTurn(sock, msg, sender, userJid, text, lobby) {
  const game = lobby.gameState;
  if (!game) return false;

  if (game.currentPlayer && game.currentPlayer !== userJid) {
    await sock.sendMessage(sender, {
      text: `✗ It's not your turn. Waiting on @${game.currentPlayer.split('@')[0]}.`,
      raw: true,
      mentions: [game.currentPlayer]
    }, { quoted: msg });
    return true;
  }

  const result = lobby.gameModule.handleTurn(game, userJid, text);
  if (!result) return true;

  lobby.turnToken++;
  if (lobby.turnTimeout) {
    clearTimeout(lobby.turnTimeout);
    lobby.turnTimeout = null;
  }

  const sent = await sock.sendMessage(sender, {
    text: result.text,
    raw: true,
    mentions: result.mentions || []
  }, { quoted: msg });

  if (sent && sent.key && sent.key.id) {
    game.lastMessageId = sent.key.id;
  }

  if (result.gameOver) {
    await endGame(sender, lobby);
    return true;
  }

  scheduleTurnTimeout(sock, sender, lobby);
  return true;
}

function scheduleTurnTimeout(sock, sender, lobby) {
  if (lobby.turnTimeout) {
    clearTimeout(lobby.turnTimeout);
    lobby.turnTimeout = null;
  }

  const myToken = ++lobby.turnToken;

  lobby.turnTimeout = setTimeout(async () => {
    // If the token changed since this timer was scheduled, the turn was
    // already answered and this timer is stale. Same if the lobby moved
    // on or was torn down.
    if (lobby.turnToken !== myToken) return;
    if (lobby.state !== 'running') return;
    if (!lobby.gameState) return;

    const result = lobby.gameModule.handleTimeout(lobby.gameState);
    if (!result) return;

    const sent = await sock.sendMessage(sender, {
      text: result.text,
      raw: true,
      mentions: result.mentions || []
    });

    if (sent && sent.key && sent.key.id) {
      lobby.gameState.lastMessageId = sent.key.id;
    }

    if (result.gameOver) {
      await endGame(sender, lobby);
      return;
    }

    scheduleTurnTimeout(sock, sender, lobby);
  }, config.lobbySettings.turnTimeoutMs);
}

async function endGame(sender, lobby) {
  if (lobby.turnTimeout) {
    clearTimeout(lobby.turnTimeout);
    lobby.turnTimeout = null;
  }

  global.gameLobbies.delete(sender);
}

async function pruneLobbies(sock) {
  const now = Date.now();

  for (const [chatJid, lobby] of global.gameLobbies.entries()) {
    if (lobby.state !== 'waiting') continue;

    if (now >= lobby.deadline) {
      if (lobby.players.length < lobby.minPlayers) {
        await sock.sendMessage(chatJid, {
          text: `🛑 Lobby closed — not enough players (${lobby.players.length}/${lobby.minPlayers}).`,
          raw: true
        });
        global.gameLobbies.delete(chatJid);
      } else {
        await startGame(formatter.wrapSocket(sock, lobby.gameType), chatJid, lobby);
      }
    }
  }
}

module.exports = {
  createLobby,
  buildLobbyText,
  postLobby,
  postJoinUpdate,
  postLeaveUpdate,
  startGame,
  handleGameTurn,
  endGame,
  pruneLobbies
};