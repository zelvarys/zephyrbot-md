# Conventions

Project conventions for the ZephyrBot expansion. These extend the existing
guidance in `CONTRIBUTING.md`.

## Code style

- CommonJS modules.
- Single quotes, semicolons, two-space indentation.
- TypeScript and JavaScript are both supported. New modules may be `.ts`;
  existing `.js` files remain valid. Add types at module boundaries and avoid
  `any` when practical.
- Small focused functions. Split anything beyond roughly 60 lines.
- Comments explain why, not what.
- No decorative banners or emojis in code or commit messages.

## Command modules

- One command per file under `src/commands/<category>/`.
- Export a single object with metadata and a `handler`.
- Keep handlers thin. Move reusable logic into `src/services/`.
- Validate input early and reply with a clear usage hint.
- Never throw for expected failures such as missing arguments, unsupported
  platforms, or unavailable services.

## User-facing errors

- Use `src/utils/replyHelpers.js`.
- Keep failures short and non-technical.
- Do not expose provider names, API keys, stack traces, or raw HTTP errors.
- Good: "I couldn't process that right now. Please try again later."
- Avoid: "Gemini API returned 429 rate limit exceeded".

## Configuration

- Add new environment variables to `.env.example` with comments.
- Validate required variables in `src/config/environment.js` and fail fast.
- Optional integrations must not block startup when unset.
- Never commit `.env`, `data/`, `auth_info/`, or `temp/`.

## Dependencies

- Prefer built-in Node APIs and existing dependencies.
- Add a dependency only when it removes significant complexity.
- Verify Termux compatibility before relying on native modules.
- Document heavy or optional dependencies in `README.md`.

## Content data

- Static data lives in `content/` as JSON and is committed.
- Runtime state lives in `data/` and is gitignored.
- Load content through `src/utils/contentLoader.js` so it is cached.

## Testing and verification

- Run `node --check` on changed files.
- Run the registry smoke check.
- Manually test new commands in a private chat and, where relevant, a group.
- Test missing arguments, invalid input, and network failure paths.

## Commits

- Commit in small chunks as work completes; do not wait for a whole phase.
- Use imperative subjects under 72 characters.
- Prefixes: `feat`, `fix`, `refactor`, `chore`, `docs`.
- Stage only the files relevant to the chunk.
- Do not commit generated runtime files or secrets.
