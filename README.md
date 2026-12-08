# ZephyrBot MD

Version 2.1.0

A feature-rich WhatsApp bot built on Baileys. It includes AI tools, an economy
and pet system, single-player and multiplayer games, media downloaders,
document generation, media editing, group moderation, and everyday utilities.

## Features

- **AI:** chatbot replies, translation, text-to-speech, summaries, and group
  moods.
- **Adventure:** wallet, bank, daily and weekly rewards, work, begging, fishing,
  hunting, mining, treasure, arena, dungeons, pets, shop, inventory, gifts,
  levels, and gambling games.
- **Games:** hangman, trivia, riddles, number guessing, word scramble, anagram,
  eye test, word chain, Wordle, would-you-rather, tic-tac-toe, bombshell, and
  cluster.
- **Downloader:** YouTube, TikTok, Facebook, Reddit, Twitter/X, Pinterest,
  Threads, SoundCloud, Spotify metadata, CapCut, Google Drive, Android apps,
  and GitHub repositories.
- **Documents:** PDF, Word, Excel, JSON, CSV, XML, HTML, ICS, VCF, ZIP, charts,
  tables, collages, HTML-to-image, text extraction, and diary entries.
- **Media editor:** image and video filters and conversion presets backed by
  FFmpeg.
- **Group and admin:** welcome/goodbye, anti-feature toggles, warnings, mutes,
  banned words and countries, moderation, member management, and group tools.
- **Owner and bot controls:** mode, sudo, permits, bans, blocks, broadcast,
  variables, custom commands, reactions, reload, shell, update, and shutdown.
- **General, search, and tools:** notes, AFK, profile pictures, quotes, URL
  tools, encoding, hashing, passwords, translation, weather, wiki, dictionary,
  anime search, QR codes, and stickers.

## Requirements

- Node.js 20 or newer
- FFmpeg
- Python and `yt-dlp`
- Deno for yt-dlp's YouTube support
- `rsvg-convert` is optional but recommended for chart, table, and
  HTML-to-image commands

On Termux:

```bash
pkg update && pkg upgrade
pkg install nodejs git ffmpeg python deno librsvg
pip install -U "yt-dlp[default]"
```

## Install

```bash
git clone https://github.com/zelvarys/zephyrbot-md.git
cd zephyrbot-md
npm install
cp .env.example .env
```

Edit `.env` with your own owner number, bot name, prefix, and Gemini key.

## TypeScript and JavaScript

The source is intentionally hybrid: currently **76 TypeScript files and 51
JavaScript files** (about 60% TS / 40% JS). Newer command modules are
TypeScript; many older models, services, and utilities remain JavaScript.
Registry compatibility adapters (`compat.*`) are split between JavaScript and
TypeScript. They wrap current flat command modules and are not old-version
code. `index.ts` is the entry point.

- `npm start` runs the source through `ts-node`.
- `npm run typecheck` checks TypeScript and leaves JavaScript unchecked.
- `npm run smoke` loads the command registry, validates every command, and
  checks shipped content JSON for completeness and consistency.
- `npm run build` compiles both `.ts` and `.js` to `dist/` and copies
  `content/` and `assets/`.
- `npm run start:dist` runs the compiled build.

`tsconfig.json` enables `allowJs` and disables `checkJs`. TypeScript is pinned
to 5.x because TypeScript 7 uses platform-native binaries that do not support
Android/Termux.

## Configuration

Copy `.env.example` to `.env` and fill in:

- `OWNER_NUMBER` - owner phone number, digits only with country code
- `OWNER_LID` - owner WhatsApp LID, if your account delivers LIDs
- `BOT_NAME` - bot display name
- `BOT_NUMBER` - bot phone number used for pairing
- `BOT_PREFIX` - command prefix, usually `/`
- `BOT_HOST` - optional menu host label
- `DEVELOPERS` - comma-separated names for the menu's Developers section
- `GEMINI_API_KEY_1` through `_5` - at least one is required
- `DAILY_AI_LIMIT` - max AI requests per user per day

The bot rotates through Gemini keys on rate limits or errors.

## Run

```bash
npm start
```

On first start, or whenever `auth_info` does not contain a registered session,
the bot reads `BOT_NUMBER` from `.env` and prints an 8-digit pairing code. Enter
it in WhatsApp under **Linked Devices > Link with phone number**. The code
expires quickly; the bot requests a fresh one if it is not used.

Run only one instance at a time. Starting PM2 and `npm start` together makes
both processes fight over the same `auth_info` session and causes connection
`440` / `Bad MAC` errors.

## Run with PM2

```bash
npm install -g pm2
npm run pm2:start
npm run pm2:logs
```

Use `npm run pm2:restart` after a restart. It falls back to `pm2 start` when
the app is no longer in PM2's list. The npm scripts invoke PM2 through Node so
they still work when Termux cannot execute the global `pm2` shebang. Do not run
`npm start` while PM2 is running. On Termux, keep the wake lock enabled and
disable battery optimization for Termux so Android does not kill PM2.

## Project structure

```
index.ts            Process entry point
src/
  core/             Bot, socket, global state, registry, permissions
  routing/          Message, command, game, lobby, chatbot routing
  commands/         Command handlers grouped by category
  services/         AI, media, games, documents, external APIs
  models/           JSON persistence
  utils/            Shared helpers
  types/            Shared TypeScript types
  config/           Environment, constants, menu order
content/            Static game, fun, and economy content
data/               Runtime state, gitignored
assets/             Bot image
auth_info/          Baileys credentials, gitignored
temp/               Transient files, gitignored
scripts/            Smoke and build helper scripts
dist/               Compiled output, gitignored
```

## Commands

Type `/menu` or `/help` to see the full menu. The bot currently registers
**278 commands** across the categories below.

| Category | Count |
| --- | ---: |
| Admin | 30 |
| AI | 5 |
| Bot | 13 |
| Document | 20 |
| Downloader | 15 |
| Adventure | 32 |
| Fun | 14 |
| Games | 15 |
| General | 19 |
| Group | 33 |
| Media | 7 |
| Media Editor | 17 |
| Owner | 40 |
| Search | 4 |
| Tools | 14 |

## Data and persistence

Runtime state lives in `data/` and is gitignored:

- `user_profiles.json` - profiles, points, levels, economy balances, inventory,
  pets, and cooldowns
- `game_statistics.json` - per-game play counts and total points
- `bot_settings.json` - mode, chatbot state, sudo, vars, custom commands,
  reactions, flags, bans, and permits
- `group_settings.json` - per-group toggles, welcome/goodbye text, warnings, and
  moderation settings
- `notes.json`, `afk.json` - notes and AFK status
- `diary/` - generated diary entries

Content that ships with the bot lives in `content/` and is committed:

- `economy.json`
- `wordle.json`
- `wordchain_starters.json`
- `wyr.json`
- `proverbs.json`
- `compliments.json`
- `roasts.json`
- `truths.json`
- `trivia_questions.json`
- `word_scramble.json`
- `riddles.json`
- `country_flags.json`
- `hangman_words.json`

## Notes

- `data/` is created at runtime. Do not commit it.
- `auth_info/` holds the WhatsApp session. Delete it to re-pair.
- `temp/` holds transient media files and is safe to clear.
- Bot version is set in `package.json` and `src/config/appConstants.ts`.

## Contributing

See `CONTRIBUTING.md` for setup, style, testing, and commit guidelines.

## License

MIT. See `LICENSE` for details.
