# Rebrand: ZephyrBot

This document tracks the rename from the old bot identity to ZephyrBot.

## Identity

- Display name: `ZephyrBot`
- Menu title: `ZephyrBot MD`
- Default prefix: `/`

## Repository changes

- [ ] `package.json` name, description, PM2 script name.
- [ ] `.env.example` defaults: `BOT_NAME`, `BOT_PREFIX`, `BOT_HOST`.
- [ ] `README.md` title, install paths, PM2 name, prefix documentation.
- [ ] `CONTRIBUTING.md` clone paths.
- [ ] `src/core/whatsappBot.js` banner uses config.
- [ ] `src/utils/mentionHelpers.js` uses `@zephyrbot`.
- [ ] `src/services/external/dictionaryClient.js` user agent.
- [ ] `src/commands/aiCommands.js` example text.
- [ ] Menu developer line.
- [ ] `src/config/commandAliases.js` or per-command aliases.
- [ ] `docs/` references.

## Manual steps outside the repository

- [ ] Rename the GitHub repository from `incognito-bot` to `zephyrbot`.
- [ ] Update the local clone directory name if desired.
- [ ] Update the real `.env`:
  - `BOT_NAME=ZephyrBot`
  - `BOT_PREFIX=/`
  - `BOT_HOST=` (optional; defaults to hostname or Termux)
- [ ] Update PM2 process name and saved process list.
- [ ] Re-pair or restart the bot after the prefix change.

## Notes

- Old `!` commands stop working after the prefix switch unless the owner keeps
  `BOT_PREFIX=!`.
- Aliases are preserved, so existing command names continue to resolve.
- The owner/developer profile text is not part of the bot identity rename and is
  left unchanged unless requested.
