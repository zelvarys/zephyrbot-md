function initialize() {
  global.userData = {};
  global.gameStats = {};

  global.botMode = 'public';
  global.chatbotState = false;
  global.groupMoods = {};
  global.sudoUsers = [];
  global.botVars = {};
  global.customCommands = {};
  global.commandReactions = {};
  global.anticall = false;
  global.autoreact = false;
  global.botFlags = {};
  global.bannedUsers = [];
  global.permittedUsers = [];
  global.chatbotDm = true;

  global.activeGames = new Map();
  global.tictactoeGames = new Map();
  global.gameLobbies = new Map();

  global.userCooldowns = new Map();
  global.userLastCommand = new Map();
  global.aiCooldowns = new Map();
  global.aiUsage = new Map();

  global.groupData = {};
  global.groupSettings = {};
  global.contactNames = {};
  global.presences = {};
  global.chatHistory = {};

  global.botMessageIds = new Set();
  global.botMessageChats = new Map();
  global.gameMessageIds = new Set();
  global.helpMessageIds = new Map();

  global.botInstance = null;

  global.botStats = global.botStats || {
    messagesReceived: 0,
    commandsExecuted: 0,
    gamesPlayed: 0,
    startTime: new Date()
  };
}

module.exports = { initialize };
export {};
