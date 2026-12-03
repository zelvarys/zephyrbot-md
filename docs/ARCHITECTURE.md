# Architecture

This document describes how the bot is structured today and how the target
structure works after Phase 0.

## TypeScript and JavaScript

The codebase is a hybrid. Existing modules are CommonJS JavaScript, and new
modules can be TypeScript. Both run together through `ts-node`:

- `npm start` uses `node -r ts-node/register/transpile-only index.js`.
- `npm run start:js` runs the plain JavaScript entry point.
- `npm run typecheck` checks TypeScript files with `tsc --noEmit`.
- `npm run build` emits JavaScript to `dist/`, and `npm run start:dist` runs it.
- `npm run smoke` loads the registry with `ts-node`.

`tsconfig.json` enables `allowJs` and disables `checkJs`, so JavaScript is not
type-checked while TypeScript modules are. Shared types live in `src/types/`.
TypeScript is pinned to 5.x because TypeScript 7 uses native platform binaries
that do not support Android/Termux.

## Routing flow

```
messages.upsert
  -> socketEvents.handleMessagesUpsert
    -> messageRouter.routeMessage
      -> private-mode gate
      -> lobby router (if a lobby is active)
      -> prefix check
        -> commandRouter.routeCommand
          -> registry lookup
          -> permission check
          -> cooldown check
          -> command handler
      -> game answer router
      -> chatbot router
```

`commandRouter` no longer contains a `switch`. It resolves a command from the
registry, enforces access, then calls the handler.

## Command module contract

Each command lives in `src/commands/<category>/<name>.js` and exports a single
object:

```js
module.exports = {
  name: 'ping',
  aliases: ['p'],
  category: 'General',
  description: 'Measure bot latency',
  usage: 'ping',
  order: 10,
  ownerOnly: false,
  adminOnly: false,
  groupOnly: false,
  cooldown: 2000,
  handler: async (ctx) => {
    const { sock, msg, sender } = ctx;
    await sock.sendMessage(sender, { text: 'Pong!' }, { quoted: msg });
  }
};
```

A module may also export an array of definitions. The transitional
`legacy.js` files under each category use this to wrap the original handlers
while they are migrated one by one.

### Handler context

| Field | Meaning |
| --- | --- |
| `sock` | Baileys socket |
| `bot` | Bot instance |
| `msg` | Incoming message |
| `sender` | Chat JID |
| `userJid` | Sender JID |
| `args` | Whitespace-split arguments |
| `fullText` | Everything after the command |
| `isGroup` | Whether the chat is a group |
| `command` | Resolved command name |
| `config` | Composed config object |

Handlers must not throw for expected failures. They should reply with a short,
friendly message. Unexpected errors are caught by the router.

## Registry

`src/core/commandRegistry.js`:

- Recursively loads `src/commands/**/*.js`.
- Skips files that do not export `name` and `handler`.
- Registers the primary name and every alias.
- Detects duplicate names and aliases.
- Exposes `get(name)`, `all()`, `byCategory()`, and `menuCategories()`.

Categories are ordered to match `PLANNED_MENU.md`. Commands inside a category are
sorted by `order`, then by name. Commands without `order` fall to the end
alphabetically.

## Permissions

`src/core/permissions.js` exposes:

- `isOwner(userJid)` - wraps `utils/ownerChecker`.
- `isSudo(userJid)` - checks the persisted sudo list.
- `isGroupAdmin(sock, groupJid, userJid)` - uses cached `global.groupData`, then
  refreshes metadata if needed.
- `authorize(command, ctx)` - returns `{ ok, reason }`.

Order of checks: group-only, owner, sudo, admin, then general access.

## Models and persistence

All models use `src/models/jsonRepository.js` for atomic-ish JSON writes.

Planned models:

- `userModel` - profile, points, XP, level.
- `economyModel` - balance, bank, inventory, pet, daily/weekly timestamps.
- `groupSettingsModel` - per-group feature toggles, welcome/goodbye, warnings.
- `botStateModel` - mode, chatbot, moods, global toggles, sudo, banned users.
- `noteModel` - per-chat notes.
- `afkModel` - AFK status and messages.
- `variableModel` - get/set/list/delete variables.
- `customCommandModel` - user-defined commands.

Runtime files stay under `data/` and are gitignored.

## Menu generation

The menu command reads the registry and renders the PLANNED_MENU layout:

- Title: `ZephyrBot MD`.
- Host: `os.hostname()` or `Termux`.
- Mode, prefix, live command count, uptime, storage.
- Categories in PLANNED_MENU order.
- A Developers section.

Storage is calculated with `fs.statfsSync`. Uptime comes from the bot instance.

## Reply and fallback style

`src/utils/replyHelpers.js` centralizes user-facing failure text. Rules:

- Never show stack traces, provider names, or raw API errors.
- Keep messages short and actionable.
- Example: "I couldn't process that right now. Please try again later."
- Commands that need configuration say so plainly, without naming env vars in
  chat.

## Adding a command

1. Create the module under the correct category.
2. Fill in metadata and `handler`.
3. Add aliases if needed.
4. Add a reaction emoji in `appConstants.commandReactions` if desired.
5. Add content JSON under `content/` when the command needs static data.
6. Run the registry smoke check.

No router edits are required.

## Directory layout (target)

```
src/
  core/           bot, socket, global state, registry, permissions
  routing/        message, command, game, lobby, chatbot, group event routers
  commands/
    admin/
    ai/
    bot/
    document/
    downloader/
    adventure/
    fun/
    games/
    general/
    group/
    media/
    mediaEditor/
    owner/
    search/
    tools/
  services/       ai, media, games, external, documents, economy
  models/         JSON persistence
  utils/          shared helpers
  types/          shared TypeScript types
  config/         environment, constants, aliases
content/          static game and economy data
data/             runtime state, gitignored
docs/             project documentation
```
