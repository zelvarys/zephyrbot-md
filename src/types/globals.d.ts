export {};

declare global {
  var userData: Record<string, any>;
  var gameStats: Record<string, any>;
  var botMode: string;
  var chatbotState: boolean;
  var groupMoods: Record<string, string>;
  var sudoUsers: string[];
  var botVars: Record<string, string>;
  var customCommands: Record<string, any>;
  var commandReactions: Record<string, string>;
  var anticall: boolean;
  var autoreact: boolean;
  var botFlags: Record<string, boolean>;
  var bannedUsers: string[];
  var permittedUsers: string[];
  var chatbotDm: boolean;
  var alwaysOnlineTimer: any;

  var activeGames: Map<string, any>;
  var tictactoeGames: Map<string, any>;
  var gameLobbies: Map<string, any>;

  var userCooldowns: Map<string, number>;
  var userLastCommand: Map<string, string>;
  var aiCooldowns: Map<string, number>;
  var aiUsage: Map<string, number>;

  var groupData: Record<string, any>;
  var groupSettings: Record<string, any>;
  var contactNames: Record<string, string>;
  var presences: Record<string, any>;
  var chatHistory: Record<string, any[]>;

  var botMessageIds: Set<string>;
  var botMessageChats: Map<string, string>;
  var gameMessageIds: Set<string>;
  var helpMessageIds: Map<string, any>;

  var botInstance: any;
  var botStats: {
    messagesReceived: number;
    commandsExecuted: number;
    gamesPlayed: number;
    startTime: Date;
  };
}
