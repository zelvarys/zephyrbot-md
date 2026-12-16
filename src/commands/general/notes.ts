import type { CommandContext, CommandDefinition } from '../../types/command';

const config = require('../../config');
const replies = require('../../utils/replyHelpers');
const notes = require('../../models/notesModel');
const permissions = require('../../core/permissions');
const { getQuotedText } = require('../../utils/messageHelpers');

const NAME_PATTERN = /^[a-z0-9_-]{1,30}$/i;
const MAX_TEXT = 2000;

function cleanName(value: string): string {
  return (value || '').trim();
}

const addnoteCommand: CommandDefinition = {
  name: 'addnote',
  category: 'General',
  description: 'Save a note in this chat',
  usage: 'addnote <name> <text>',
  order: 40,
  handler: async ({ sock, msg, sender, userJid, args }: CommandContext) => {
    const name = cleanName(args[0]);

    if (!NAME_PATTERN.test(name)) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('addnote <name> <text>', config.prefix)
      );
    }

    const text = (args.slice(1).join(' ').trim() || getQuotedText(msg).trim()).trim();

    if (!text) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('addnote <name> <text>', config.prefix)
      );
    }

    if (text.length > MAX_TEXT) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.invalidInput(`Please keep the note under ${MAX_TEXT} characters.`)
      );
    }

    const saved = notes.add(sender, name, text, userJid);
    return replies.rawReply(
      sock,
      msg,
      sender,
      saved.existed
        ? `✓ Note *${saved.name}* updated.`
        : `✓ Note *${saved.name}* saved.`
    );
  }
};

const getnoteCommand: CommandDefinition = {
  name: 'getnote',
  category: 'General',
  description: 'Read a saved note',
  usage: 'getnote <name>',
  order: 41,
  handler: async ({ sock, msg, sender, args }: CommandContext) => {
    const name = cleanName(args[0]);

    if (!name) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('getnote <name>', config.prefix)
      );
    }

    const note = notes.get(sender, name);

    if (!note) {
      return replies.reply(sock, msg, sender, replies.invalidInput(`There is no note named ${name}.`));
    }

    return replies.rawReply(sock, msg, sender, `*Note: ${note.name}*\n\n${note.text}`);
  }
};

const delnoteCommand: CommandDefinition = {
  name: 'delnote',
  category: 'General',
  description: 'Delete a saved note',
  usage: 'delnote <name>',
  order: 42,
  handler: async ({ sock, msg, sender, userJid, args, isGroup }: CommandContext) => {
    const name = cleanName(args[0]);

    if (!name) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.missingInput('delnote <name>', config.prefix)
      );
    }

    const note = notes.get(sender, name);

    if (!note) {
      return replies.reply(sock, msg, sender, replies.invalidInput(`There is no note named ${name}.`));
    }

    const isOwner = permissions.isOwner(userJid) || permissions.isSudo(userJid);
    const isAdmin = isGroup ? await permissions.isGroupAdmin(sock, sender, userJid) : false;

    if (note.author !== userJid && !isOwner && !isAdmin) {
      return replies.reply(
        sock,
        msg,
        sender,
        replies.noPermission('Only the note creator or a group admin can delete this note.')
      );
    }

    notes.remove(sender, note.name);
    return replies.rawReply(sock, msg, sender, `✓ Note *${note.name}* deleted.`);
  }
};

const listnoteCommand: CommandDefinition = {
  name: 'listnote',
  category: 'General',
  description: 'List saved notes in this chat',
  order: 43,
  handler: async ({ sock, msg, sender }: CommandContext) => {
    const names = notes.list(sender);

    if (names.length === 0) {
      return replies.reply(sock, msg, sender, 'There are no notes saved in this chat.');
    }

    const visible = names.slice(0, 50);
    const lines = [`*Notes (${names.length})*`, '', ...visible.map((name: string) => `- ${name}`)];

    if (names.length > visible.length) {
      lines.push(`...and ${names.length - visible.length} more.`);
    }

    return replies.rawReply(sock, msg, sender, lines.join('\n'));
  }
};

module.exports = [addnoteCommand, getnoteCommand, delnoteCommand, listnoteCommand];
