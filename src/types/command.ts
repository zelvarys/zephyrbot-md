export interface CommandContext {
  sock: any;
  bot: any;
  msg: any;
  sender: string;
  userJid: string;
  args: string[];
  fullText: string;
  isGroup: boolean;
  command: string;
  config: any;
}

export interface CommandDefinition {
  name: string;
  aliases?: string[];
  category: string;
  description?: string;
  usage?: string | string[];
  order?: number;
  ownerOnly?: boolean;
  sudoAllowed?: boolean;
  adminOnly?: boolean;
  botAdmin?: boolean;
  groupOnly?: boolean;
  groupCreatorOnly?: boolean;
  cooldown?: number;
  handler: (ctx: CommandContext) => Promise<unknown> | unknown;
}
