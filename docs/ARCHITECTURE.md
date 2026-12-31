# Architecture

This document describes the current structure of the bot.

## TypeScript and JavaScript

The source is intentionally hybrid: about 60% TypeScript and 40% JavaScript.
Newer feature modules use TypeScript. Many older models, services, and
utilities remain JavaScript. Registry compatibility adapters (`compat.*`) are
split between JavaScript and TypeScript and wrap current flat command modules;
they are not old-version code. `index.ts` is the entry point.

- `npm start` uses `node -r ts-node/register/transpile-only index.ts`.
- `npm run typecheck` checks TypeScript with `tsc --noEmit`; JavaScript is not
  type-checked.
- `npm run build` emits both `.ts` and `.js` modules to `dist/`, copies
  `content/` and `assets/`, and `npm run start:dist` runs the compiled build.
- `npm run smoke` loads the registry with `ts-node` and validates shipped
  content JSON.

`tsconfig.json` enables `allowJs` and disables `checkJs`. Shared types live in
`src/types/`. TypeScript is pinned to 5.x because TypeScript 7 uses
platform-native binaries that do not support Android/Termux.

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

Each command lives in `src/commands/<category>/` and may be TypeScript or
JavaScript. Modules export a definition or an array of definitions:

```ts
module.exports = {
  name: 'ping',
  category: 'General',
  description: 'Measure bot latency',
  usage: 'ping',
  order: 10,
  ownerOnly: false,
  sudoAllowed: false,
  adminOnly: false,
  groupOnly: false,
  groupCreatorOnly: false,
  cooldown: 2000,
  handler: async (ctx) => {
    const { sock, msg, sender } = ctx;
    await sock.sendMessage(sender, { text: 'Pong!' }, { quoted: msg });
  }
};
```

A module may also export an array of definitions. Several category modules
group related commands in one file; the registry flattens arrays automatically.

The `compat.*` modules under each category are thin adapters that register
current flat command modules such as `aiCommands` and `userCommands` with the
registry. They are not a previous bot version.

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

`src/core/commandRegistry.ts`:

- Recursively loads `.ts` and `.js` command modules from `src/commands`
  (compiled `.js` files in `dist`).
- Skips files that do not export `name` and `handler`.
- Registers the primary name and any declared alias. Only `menu` has one
  (`help`).
- Detects duplicate names and aliases.
- Exposes `get(name)`, `all()`, `menuCategories()`, `getCommandNames()`, and
  `getProblems()`.

Categories follow `CATEGORY_ORDER` in the registry. Commands inside a category
are sorted by `src/config/menuOrder.ts`, then by `order`, then by name.
Unlisted commands fall to the end alphabetically.

## Permissions

`src/core/permissions.ts` exposes:

- `isOwner(userJid)` - wraps `utils/ownerChecker`.
- `isSudo(userJid)` - checks the persisted sudo list.
- `isGroupAdmin(sock, groupJid, userJid)` - uses cached `global.groupData`, then
  refreshes metadata if needed.
- `isGroupCreator(sock, groupJid, userJid)` - refreshes metadata and checks for
  the group `superadmin`.
- `authorize(command, ctx)` - returns `{ ok, message }`.

Order of checks: group-only, strict owner, admin, group-creator-only, bot-admin,
then general access. `ownerOnly` commands admit only the owner unless
`sudoAllowed` is also set, in which case sudo users are admitted too.
`groupCreatorOnly` commands admit only the group creator, with no owner or sudo
bypass. Category names do not affect authorization; `adminOnly` commands still
let owner and sudo bypass group-admin checks.

## Models and persistence

All models use `src/models/jsonRepository.js` for atomic-ish JSON writes.

- `userModel` - profile, XP, level, and tier support.
- `economyModel` - gold wallet, health, inventory, pets, and daily timestamps.
- `groupSettingsModel` - per-group feature toggles and welcome/goodbye.
- `botStateModel` - mode, chatbot, global toggles, sudo, bans, permits,
  variables, custom commands, and reactions.
- `notesModel` - per-chat notes.

Runtime files stay under `data/` and are gitignored.

## Menu generation

The menu command reads the registry and renders the configured menu layout:

- Title: `ZephyrBot MD`.
- Host: `os.hostname()` or `Termux`.
- Mode, prefix, live command count, uptime, memory.
- Categories in `menuOrder.ts` order.

Memory is calculated with `os.totalmem()` and `os.freemem()`. Uptime comes from the bot instance.

## AI services

`src/services/ai/aiClient.js` is the shared entry point for AI requests.
`src/services/ai/geminiClient.js` calls the Gemini `generateContent` endpoint
with `gemini-3.5-flash-lite`, using `GEMINI_API_KEY_1` through
`GEMINI_API_KEY_5`. Requests rotate round-robin through the configured keys,
starting with the next key in sequence for every request. If a key fails, the
remaining keys are tried in order for that request. There is no model fallback.
The same model handles text, chatbot, image, and audio requests. Images and
audio are sent as base64 `inlineData` parts, with audio converted to MP3 before
transcription. Chatbot requests use a minimal thinking level for low latency.

`src/routing/chatbotRouter.ts` downloads direct image messages or quoted image
replies with `downloadChatbotImage` from the media download helpers and passes
the image to `chatbotConversation.generateResponse`. Chatbot requests use
structured system, user, and assistant messages with recent conversation
history so the model can respond naturally and keep context across turns.
Group images only trigger the chatbot when the bot is tagged or replied to;
direct messages follow the `chatbotdm` toggle.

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
3. Do not add aliases; only `menu` declares `help`.
4. Add a reaction emoji in `appConstants.commandReactions` if desired.
5. Add content JSON under `content/` when the command needs static data.
6. Run the registry smoke check.

No router edits are required.

## Directory layout

```
src/
  core/           bot, socket, global state, registry, permissions
  routing/        message, command, game, lobby, and chatbot routers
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
    owner/
    search/
    tools/
  services/       ai, media, games, external, and documents
  models/         JSON persistence
  utils/          shared helpers
  types/          shared TypeScript types
  config/         environment, constants, menu order
content/          static game, fun, and economy data
data/             runtime state, gitignored
docs/             project documentation
```
