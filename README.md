# Muse

React + Vite + Tailwind with a Cloudflare Worker and Workers AI.

Run `npm install`, then `npm run dev`. No Cloudflare login is needed for local development. The dev server disables remote bindings and returns 15 sample ideas instead of calling Workers AI. These are placeholders for testing the design and flow. Local database migrations run automatically before the dev server starts. No API key belongs in the frontend.

For real AI, sign in with `npx wrangler login` and run `npm run dev:ai`. This keeps the app and database local while calling remote Workers AI, which consumes your Cloudflare AI usage. Failures show a retry message; real-AI mode never silently substitutes sample ideas. Photo sparks uses written observations (it does not see the image); Role play uses the selected role. Both return 15 idea sparks.

Check AI response handling with `npm run test:ai`. Check with `npm run typecheck` and `npm run build`. Deploy with `npm run deploy` after signing in. The Worker serves the app and `/api/muse` together.

Projects and sessions persist in D1 (a separate local database during development). The review comparison action is still a local placeholder.

## Projects and D1

Projects have a name, challenge and one resumable session. Session edits autosave after 500 ms. Conflicting tab saves require an explicit reload or replace action.

Create a database with `npx wrangler d1 create muse`, then replace the placeholder database ID in wrangler.jsonc. Apply migrations with `npx wrangler d1 migrations apply muse --local` for development and `npx wrangler d1 migrations apply muse --remote` for production. Migration 0002 removes all earlier projects (including the seeded bookstore) when accounts are introduced. `worker/selfMigrate.ts` is a temporary fallback that applies 0002 and 0003 on the first request when no one can run Wrangler against production; remove it once it has run.

The Vite dev server sets `ALLOW_LOCAL=true` and `MOCK_AI=true` automatically; no `.dev.vars` file is required. Never configure these flags in production. Run `npm run typecheck`, `npm run build`, then `npm run deploy`.

## Accounts

Users sign up with a username and password (`worker/auth.ts`). Passwords are hashed with PBKDF2; the session cookie token is stored only as a SHA-256 hash in D1. Every `/api` route except `/api/auth/*` requires a login, and projects belong to one user. Signed-out visitors only see the landing page.

Set `REGISTRATION_OPEN` to `"false"` in wrangler.jsonc to stop new sign-ups. Rate limits: `AI_LIMIT` (20 AI requests per user per minute) and `AUTH_LIMIT` (10 login/sign-up attempts per IP per minute). Non-GET API requests must come from the app's own origin.

## Random photo sparks

Configure `UNSPLASH_ACCESS_KEY` in the local `.dev.vars` file and as a Cloudflare Worker secret (`bunx wrangler secret put UNSPLASH_ACCESS_KEY`). Keep this key out of frontend code. Photo sparks fetches randomized batches across Unsplash; queues persist with the project session. Missing credentials or Unsplash errors show a retry state. New sessions receive a fresh queue. The homepage demonstration remains illustrative.

In review, Photo sparks uses Workers AI Llama 4 Scout to read the displayed image together with the project challenge and the user's thoughts. Role play remains text-only. Speech transcription/grouping does not receive image context. Run `bun run dev:ai` for live Workers AI testing.

