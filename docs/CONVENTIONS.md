# Conventions

Project conventions for the ZephyrBot expansion. These extend the existing
guidance in `CONTRIBUTING.md`.

## Code style

- CommonJS modules.
- Single quotes, semicolons, two-space indentation.
- The source is intentionally hybrid (`.ts` and `.js`). New complex feature
  modules should use TypeScript; existing JavaScript modules remain valid.
- Add types at module boundaries and avoid `any` when practical.
- Small focused functions. Split anything beyond roughly 60 lines.
- Comments explain why, not what.
- No decorative banners or emojis in code or commit messages.

## Command modules

- Command modules live under `src/commands/<category>/` and are grouped by
  feature when that keeps related handlers together.
- Export a definition or an array of definitions with metadata and handlers.
- Keep handlers thin. Move reusable logic into `src/services/`.
- Validate input early and reply with a clear usage hint.
- Never throw for expected failures such as missing arguments, unsupported
  platforms, or unavailable services.

## User-facing errors

- Use `src/utils/replyHelpers.js`.
- Keep failures short and non-technical.
- Do not expose provider names, API keys, stack traces, or raw HTTP errors.
- Good: "I couldn't process that right now. Please try again later."
- Avoid: "Sandbase API returned 429 rate limit exceeded".

## Configuration

- Add new environment variables to `.env.example` with comments.
- Validate required variables in `src/config/environment.ts` and fail fast.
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

- Run `npm run typecheck` and `npm run smoke`.
- Run `npm run build` when build output or module paths change.
- Manually test new commands in a private chat and, where relevant, a group.
- Test missing arguments, invalid input, and network failure paths.

## Commits

- Commit in small chunks as work completes; do not wait for a whole phase.
- Use imperative subjects under 72 characters.
- Prefixes: `feat`, `fix`, `refactor`, `chore`, `docs`.
- Stage only the files relevant to the chunk.
- Do not commit generated runtime files or secrets.
