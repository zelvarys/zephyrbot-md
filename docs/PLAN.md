# ZephyrBot Expansion Plan

This is the master plan for growing the bot from its current command set to the
full menu described in `PLANNED_MENU.md`, and for renaming it to ZephyrBot.

## Status

- Version 2.1.0.
- Phase 0: complete.
- Phase 1: complete.
- Phase 2: complete.
- Phase 3: complete.
- Phase 4: complete.
- Phase 5: complete.
- Command coverage: all 277 planned commands plus 19 extras, 296 registered.

## Goals

- Match the category and command coverage of `PLANNED_MENU.md`.
- Rename the bot to ZephyrBot everywhere in the repository.
- Switch the default command prefix to `/`.
- Replace the flat command switch with a maintainable registry.
- Generate the menu from the registry using the PLANNED_MENU layout.
- Keep failures user-friendly and non-technical.

## Decisions

| Topic | Decision |
| --- | --- |
| Delivery | Phased, foundation first |
| Feature depth | Functional core; API/key-dependent commands fail gracefully |
| AI providers | `/codex`, `/deepseek`, `/claude` route through Gemini |
| Bot name | `BOT_NAME=ZephyrBot`, menu title `ZephyrBot MD`, prefix `/` |
| Language | TypeScript + JavaScript |
| Menu | Exact PLANNED_MENU layout with dynamic values |
| Menu host | Dynamic hostname/Termux, not hardcoded |
| Fallbacks | Plain language, no stack traces or provider names |
| Commits | Small, focused chunks committed as work completes |

## Current state

- 296 registered commands across 15 menu categories.
- Source is a deliberate hybrid: newer feature modules are TypeScript, while
  many older models, services, and utilities remain JavaScript. `compat.*`
  registry adapters are mixed and wrap current flat command modules.
- Registry-based routing, permissions, menu generation, moderation, economy,
  documents, media editing, downloaders, and AI rotation are implemented.
- `npm run typecheck`, `npm run smoke`, and `npm run build` are the standard
  verification commands.
- Runtime: Node 26 on Termux, with ffmpeg, yt-dlp, Python, Deno, and
  `rsvg-convert` available.

## Target architecture

- `src/core/commandRegistry.ts` auto-discovers command modules.
- `src/core/permissions.ts` handles owner, sudo, group admin, and group-only
  access.
- `src/routing/commandRouter.ts` looks up commands and dispatches.
- `src/commands/<category>/` holds command modules, usually grouped by feature.
- `src/models/` persists economy, group settings, notes, AFK, variables, custom
  commands, users, and bot state.
- `src/services/groupModeration.js` and socket events handle antilink, antispam,
  antidelete, antiedit, and related group features.
- Services cover AI, media, games, documents, external APIs, and economy.

See `docs/ARCHITECTURE.md` for details and `docs/COMMANDS.md` for coverage.

## Phases

### Phase 0 - Foundation and naming

- Rename to ZephyrBot across package metadata, env examples, docs, banner,
  mentions, and service user agents.
- Switch the default prefix to `/`.
- Add a partly TypeScript toolchain with `ts-node` for source execution.
- Build the command registry, permission layer, and friendly reply helpers.
- Migrate existing commands into category modules with metadata.
- Generate the menu from the registry in the PLANNED_MENU layout.
- Refactor the router and suggestion helper to use the registry.
- Install dependencies and run smoke checks.

### Phase 1 - General, Tools, Search, Fun, AI, core Media

- Notes, AFK, profile pictures, quoted/repost, runtime, uptime, URL tools.
- Encoding, hashing, morse, passwords, translation, IP and location helpers.
- Wiki, dictionary, weather, anime search.
- Fun responses, quotes, jokes, facts, compliments, roasts, ship, waifu.
- Gemini-backed `/codex`, `/deepseek`, and `/claude`.
- toimg, tomp3, togif, tojpeg, tts, attp, meme.

### Phase 2 - Group, Admin, Owner, Bot

- Group settings model and enforcement for antilink, antispam, antidelete,
  antiedit, antibot, antisticker, antitag, antivideo, antivv, antivn, antigame,
  antiscam, antibeg, banword, and bancountry.
- Warning system with reset and listing.
- Group management: add/approve, create, descriptions, pictures, invite, join,
  lock/unlock, tags, online/offline lists, welcome/goodbye, transcribe, vcf,
  approvals, scan URL.
- Owner and bot controls: sudo, permit, ban, block, broadcast, toggles, privacy,
  variables, custom commands, shell, restart, shutdown, update.

Destructive commands are owner-only and require confirmation.

### Phase 3 - Adventure and economy

- Economy model: balance, bank, inventory, pets, level, timestamps, jobs.
- Content JSON for shop, items, pets, fish, enemies, jobs, treasure.
- Commands for daily/weekly rewards, work, beg, gamble, bank, shop, pets,
  dungeons, arena, fishing, mining, hunting, and leaderboards.

### Phase 4 - Downloader, Document, Media Editor

- yt-dlp wrappers for YouTube, TikTok, Facebook, Twitter, Reddit, Pinterest,
  SoundCloud, Spotify metadata, CapCut, APK, Drive, and git clone.
- Generated files: JSON, CSV, XML, HTML, ICS, VCF, ZIP, charts, collage, PDF,
  Word, Excel, HTML-to-image, scan, table, diary, document.
- ffmpeg-based media presets such as glitch, fire, ice, matrix, metallic,
  neon, purple, sand, snow, thunder, and more.

### Phase 5 - Games expansion

- Anagram, eye/emoji guess, hint, number guess, riddle, trivia, word chain,
  would you rather, wordle, and tic-tac-toe improvements.

## Per-phase verification

- Run `npm run typecheck` for TypeScript and `node --check` over changed
  JavaScript files.
- Registry smoke load: every command has metadata and a handler.
- Menu renders with the correct count and categories.
- Manual WhatsApp test for commands that touch the socket.
- No secrets or runtime data committed.

## Risks and mitigations

- **Scope:** 277 commands is large. Phases keep each change reviewable.
- **Third-party APIs:** unreliable or key-gated. Commands fail with a short,
  friendly message and never expose provider details.
- **Termux constraints:** limited memory and disk. Prefer built-in Node APIs and
  ffmpeg; add heavy native dependencies only when required.
- **Destructive group actions:** owner-only, explicit confirmation, and clear
  replies.
- **Ambiguous menu entries:** implement a reasonable interpretation and record
  it in `docs/COMMANDS.md`.

## Out of scope for the repository

- Renaming the GitHub repository.
- Renaming the local checkout directory.
- Changing the owner's real `.env`.

These are manual steps outside the repository.
