# ZephyrBot MD

Version 2.1.0

A feature-rich WhatsApp bot built on Baileys. It includes AI tools, an economy
and pet system, single-player and multiplayer games, media downloaders,
document generation, media editing, group moderation, and everyday utilities.

## Features

- **AI:** Sandbase-backed chatbot replies with image understanding, group
  moods, translation, summaries, and provider command personas. Chatbot can
  read images sent directly or quoted in a reply; Gemini is an optional
  text/vision fallback and handles audio transcription.
- **Adventure:** wallet, bank, daily and weekly rewards, work, begging, fishing,
  hunting, mining, treasure, arena, dungeons, pets, shop, inventory, gifts,
  levels, and gambling games.
- **Games:** hangman, trivia, riddles, number guessing, word scramble, word
  chain, Wordle, would-you-rather, flag quiz, tic-tac-toe, bombshell, cluster,
  and hints.
- **Downloader:** YouTube, TikTok, Facebook, Pinterest, Spotify audio, CapCut,
  Google Drive, Android apps, GitHub repositories, and song downloads.
- **Documents:** charts, XML, Excel, VCF, HTML-to-image, URL and media
  downloads, image text/QR scanning, and Python, C++, and Rust compilation.
- **Media editor:** image filter presets such as glitch, fire, metallic,
  purple, snow, dramatic, matrix, and 1917.
- **Group and admin:** welcome/goodbye, anti-feature toggles, banned words,
  moderation, member management, and group tools.
- **Owner and bot controls:** mode, sudo, permits, bans, broadcast, reactions,
  reload, shell, update, and shutdown.
- **General, search, and tools:** notes, profile pictures, reposting, view-once
  viewing, stickers, URL and screenshot tools, encoding, decoding, hashing,
  passwords, translation, text-to-speech, weather, dictionary, wiki, anime
  search, and QR codes.

## Requirements

- Node.js 20 or newer
- FFmpeg
- Python and `yt-dlp`
- Deno for yt-dlp's YouTube support
- `rustc` for `/comrust` and a C++ compiler for `/comcpp`
- `rsvg-convert` is optional but recommended for chart and HTML-to-image
  commands

## Install

```bash
git clone https://github.com/zelvarys/zephyrbot-md.git
cd zephyrbot-md
npm install
cp .env.example .env
```

Edit `.env` with your own owner number, bot name, prefix, and Sandbase API key. Gemini keys are optional fallback keys and are required for `/transcribe`.

## Development

- `npm start` runs the source directly.
- `npm run typecheck` validates the codebase.
- `npm run smoke` loads the command registry, validates every command, and
  checks shipped content JSON for completeness and consistency.
- `npm run build` compiles the project to `dist/` and copies `content/` and
  `assets/`.
- `npm run start:dist` runs the compiled build.

## Configuration

Copy `.env.example` to `.env` and fill in:

- `OWNER_NUMBER` - owner phone number, digits only with country code
- `OWNER_LID` - owner WhatsApp LID, if your account delivers LIDs
- `BOT_NAME` - bot display name
- `BOT_NUMBER` - bot phone number used for pairing
- `BOT_PREFIX` - command prefix, usually `/`
- `SANDBASE_API_KEY` - primary AI key used for text and vision features
- `SANDBASE_MODEL` - optional model override; defaults to
  `deepseek/deepseek-v4.1-flash-1214:free`
- `GEMINI_API_KEY_1` through `_5` - optional fallback keys for text/vision and
  required for audio transcription
- `DAILY_AI_LIMIT` - max AI requests per user per day

At least one of `SANDBASE_API_KEY` or the Gemini keys must be set. Sandbase is
tried first for text and image requests; if it fails, the bot falls back to
Gemini keys when configured. `/transcribe` always uses Gemini because the
Sandbase model does not support audio. Gemini keys are rotated on rate limits
or errors.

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
they work even when the global `pm2` shebang cannot execute. Do not run
`npm start` while PM2 is running.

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
  types/            Shared types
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
**185 commands** across 13 active categories.

| Category | Count |
| --- | ---: |
| Admin | 24 |
| AI | 4 |
| Bot | 25 |
| Document | 10 |
| Downloader | 10 |
| Adventure | 33 |
| Fun | 7 |
| Games | 13 |
| General | 20 |
| Media Editor | 9 |
| Owner | 12 |
| Search | 4 |
| Tools | 14 |

## Data and persistence

Runtime state lives in `data/` and is gitignored:

- `user_profiles.json` - profiles, points, levels, economy balances, inventory,
  pets, and cooldowns
- `game_statistics.json` - per-game play counts and total points
- `bot_settings.json` - mode, chatbot state, sudo, vars, custom commands,
  reactions, flags, bans, and permits
- `group_settings.json` - per-group toggles, welcome/goodbye text, and
  moderation settings
- `notes.json` - notes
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
- `slap_gifs/`

## Notes

- `data/` is created at runtime. Do not commit it.
- `auth_info/` holds the WhatsApp session. Delete it to re-pair.
- `auth_pairs/` holds additional sessions linked with `/pair`; paired numbers
  are added to sudo automatically.
- `temp/` holds transient media files and is safe to clear.
- Bot version is set in `package.json` and `src/config/appConstants.ts`.

## Contributing

See `CONTRIBUTING.md` for setup, style, testing, and commit guidelines.

## License

MIT. See `LICENSE` for details.
