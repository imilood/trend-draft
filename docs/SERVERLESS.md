# Trend Draft on Telegram Serverless

Trend Draft's backend now has a second home: **Telegram Serverless** (https://core.telegram.org/bots/serverless), the free platform where a bot's
JavaScript runs in V8 isolates next to a built-in SQLite database, and the Mini App is hosted at `https://app<app_id>.tgcloud.ai/`.
No server, no Fly.io account, no webhook to manage. The Node/Express/grammY code in `server/` still works and is now the **legacy** path (see the end).

Status of this deployment: see the "Deploy" section. Docs read: the whole Serverless page (updated 6 Oct 2026, CLI `@tgcloud/cli` 0.2.0) and the SDK
reference the CLI scaffolds into `docs/tgcloud-sdk.md`.

## What the platform gives you (notes that shaped the port)

| Topic | Fact | Consequence for Trend Draft |
| --- | --- | --- |
| Runtime | V8 isolate. Only `sdk`, `sdk/db`, `sdk/api`, `sdk/fetch` and your own `tgcloud/` modules exist. No npm packages, no `node:` modules, no filesystem, no `Buffer`. | Pure-JS `sha256` (`lib/sha256.js`), no grammY / web3.js / resvg inside. |
| Layout | `tgcloud/schema.js`, `tgcloud/lib/**`, `tgcloud/handlers/<update_type>.js` (flat), `tgcloud/endpoints/<name>.js` (flat). Relative imports need `.js`. | Mirrors the folders here. |
| Handlers | `export default (payload, ctx)`; `ctx.update` is the full update. The webhook is managed by the platform and its `allowed_updates` is built from the handlers you deploy. | `handlers/message.js` (commands), `handlers/my_chat_member.js` (mute people who block the bot). |
| Endpoints | `POST /api/<name>`, callable **only** from the bot's Mini App by a Telegram user via `Telegram.WebApp.Serverless.call(name, input, cb)`. The platform validates init data; `ctx.initData.user` is trusted. Errors: `throw new EndpointError(msg, params)`. | All Mini App calls are endpoints. **There is no public HTTP API** (see "No public URLs" below). |
| Database | SQLite behind a Drizzle-like DSL (`sdk/db`) and raw SQL (`db.all/get/run`). Every call is async. **No foreign keys. No transactions documented.** `push` records the schema but never migrates; `npx tgcloud migrate` does (`--safe` for CI). Drops only via `.deprecated()`. | Schema in `tgcloud/schema.js` with unique indexes instead of composite primary keys and FKs; every write path is idempotent. |
| Bot API | `api.<anyMethod>(params)` returns the unwrapped result and throws `BotApiError(code, description, parameters)`. `InputFile` for uploads. | Used for `sendMessage`. |
| HTTP | `fetch` from `sdk` (JSON, text, streams, FormData). Response capped at 30 MB, read as text. No timeouts/AbortSignal documented. | CoinGecko and Solana JSON-RPC calls work through it. |
| Timers | The docs list no `setTimeout`, no cron, no scheduled handlers, no stated CPU/time limits. | No sleeps/retries inside one call; time-based work is a lazy tick + a hourly CI call (below). |
| Static hosting | `tgcloud.jsonc` -> `static.source` (here `web/dist`), `spa`, `immutable`, `headers`. `push` never builds. Don't set `X-Frame-Options`. | `npm run deploy` = build + push. |
| CLI | `init add login status diff push migrate run fetch pull reset webhook upgrade completion`. `run` executes a handler/endpoint **on the platform** against your local files (`--ctx` supplies `ctx`). | `run` is the only authenticated way to reach the app from outside, so CI uses it. |
| Auth | Token `app<id>:<secret>` from **@BotFather -> your bot -> Serverless -> CLI Access -> Access token**. It is *separate* from the bot API token. Resolution: `TGCLOUD_TOKEN` env var (CI, never written to disk) -> `.tgcloud/credentials` (written by interactive `tgcloud login`) -> error. The CLI never prompts mid-command. | See "What Milad must do". |

## How the game maps onto it

```
Mini App (web/dist, hosted by Serverless)
   Telegram.WebApp.Serverless.call('me' | 'coins' | 'searchCoins' | 'saveDraft' | 'results' | 'leaderboard' | 'myProof' | 'chain' | ...)
        |
tgcloud/endpoints/*.js  ->  tgcloud/lib/{store,tick,coingecko,merkle,game,notify,...}.js  ->  SQLite (tgcloud/schema.js)
        ^                                                                                      
Telegram updates -> tgcloud/handlers/message.js (/start /play /today /results /board /invite /mute /help)
```

* **Game rules are unchanged** (`lib/game.js` is the Node module minus types; `test/serverless.test.ts` checks it scores identically, and that
  merkle leaves/roots/memos are byte-identical to `server/merkle.ts`).
* **Auth**: no HMAC code any more. `ctx.initData.user` is verified by the platform; `start_param` (`ref_<code>`) carries referrals.
* **Cards**: resvg (PNG share cards) cannot run in an isolate. On Serverless the share card is replaced by a plain-text results message
  (picks with ✓/✗, points, rank) and the Mini App's own result screen (+ its Share button). `cardUrl` is `null`; the Mini App hides the image.
  The PNG cards still exist in the legacy path.
* **No public URLs**: the old `/api/public/summary`, `/api/dataset/*` JSON/CSV routes cannot exist (endpoints are Mini-App-only). The public dataset is
  instead exported by CI into the repo: `dataset/trending/<date>.json` (see below). Data by CoinGecko.

## Time-based work (cron): the choice

Serverless has **no scheduler** and no way for an outside party to call the app, so a cron *inside* Serverless is impossible. Trend Draft
therefore has one idempotent `tick()` (`lib/tick.js`) that does everything time-based:

1. hourly CoinGecko `/search/trending` snapshot (once per UTC hour, retried at most once a minute if CoinGecko fails),
2. daily coin-universe refresh for the "Top coins" tab,
3. lock every round past its 00:00 UTC cutoff (compute leaves + merkle root),
4. score finished days (after cutoff + 24h + 5 min), then queue result messages,
5. one reminder per day at/after 17:00 UTC,
6. drain a few queued messages (`outbox` table; no timers means batches of ~15 per call, 40 from CI).

`tick()` is triggered two ways:

* **Lazy**: at the start of every Mini App call and every bot command (guarded by a kv lock and a 20 s debounce, so it is one `SELECT` normally).
* **GitHub Actions heartbeat** (`.github/workflows/tick.yml`, hourly at :07): runs `scripts/ci-tick.ts`, which calls
  `npx tgcloud run endpoints/ciTick` with `TGCLOUD_TOKEN`. `run` is the only authenticated way into the app from outside.
  Admin endpoints (`ci*.js`) refuse anyone but user id `0`, which Telegram never issues and which only `run --ctx` can supply.

Why both: with the heartbeat alone, a late GitHub schedule would delay locking; with lazy alone, a quiet night would miss hourly snapshots.
Known limit: GitHub cron can be late by 5-30 minutes under load, so a snapshot can land in the next hour's slot. It is the same data, just later;
the day's score only needs "did the coin trend at least once that UTC day".

**Assumption to verify after the first deploy**: that `tgcloud run endpoints/ciTick` executes against the live database (the docs say `run`
executes "on the platform" with the project's DB, and the starter handler persists state between calls, but it is not stated outright). If it
runs against a scratch DB, the lazy tick still works on its own (every player action keeps the game moving) and the heartbeat is only a bonus.

## Solana memo commits

Signing an ed25519 transaction needs a crypto library (`@solana/web3.js`) or WebCrypto Ed25519; neither is documented inside the isolate.
So the **commit step runs in CI**, the **verification step runs in Serverless**:

* In Serverless: `lockRound` computes leaves and root and stores `commit_memo = td1:<date>:<n>:<root>`; the Mini App's "Verify my picks"
  re-hashes in the browser; `endpoints/chain.js` reads the memo back from Solana JSON-RPC with `fetch` and compares (`match` / `mismatch` / `unreachable`).
* In CI (`scripts/ci-tick.ts`): `ciTick` returns `pending` memos (`round` commitments and `results` hashes); the script posts each with
  `server/solana.ts` and reports signatures through `endpoints/ciCommitted`. Failed posts are retried next hour; players see "Posting to Solana…" meanwhile.
* The committer needs SOL on devnet: address `CrW19DFX7vgUoDJSAEAuH78UULRp8rSf3ZseUbLyz9Nk` (unfunded; the web faucet wants a GitHub login). Put its
  secret key in the repo secret `SOLANA_SECRET_KEY`. Without it the script skips posting; the game is unaffected.
* Later experiment: try `crypto.subtle` Ed25519 + a hand-built memo transaction inside Serverless (`fetch` to the RPC works as plain HTTP) to drop CI from this step.

## Develop and test without Telegram

`scripts/tgcloud-local/` runs the real `tgcloud/` code under Node: a module-resolution hook maps `sdk` / `sdk/db` to a shim (SQLite via `node:sqlite`,
tables created from `tgcloud/schema.js`, Bot API calls recorded, `fetch` hookable, offline CoinGecko fixtures).

```bash
npm run simulate:serverless      # 3 days, 12 players, hourly ticks, lock, CI memo hand-off, scoring, leaderboards
npm test                         # includes test/serverless.test.ts (sha256 vs node:crypto, scoring/merkle parity with the Node build, bot commands, whole loop)
npm run dev:serverless           # http://localhost:8788  serves web/dist + POST /api/<endpoint> (use ?dev=42:Alice)
SHOTS_BACKEND=serverless npx tsx scripts/screenshots.ts   # Aave-styled screenshots from the Serverless code -> docs/screenshots-serverless/
```

What the shim cannot prove: the real runtime's globals and limits (e.g. `crypto`, execution time), real `sdk/db` semantics for composite unique
indexes, and `run` against the live DB. Those are the first things to check on the first deploy (`npx tgcloud run endpoints/ciTick ...`).

## Deploy

One-time, only the bot owner can do it in Telegram:

1. **@BotFather -> @TrendDraftBot -> Serverless -> turn ON**, then **CLI Access -> Access token** (`app<id>:<secret>`).
2. Save it as `.secrets/tgcloud_cli_token` (gitignored) and run `TGCLOUD_TOKEN=$(cat .secrets/tgcloud_cli_token) npm run deploy`
   (or `npx tgcloud login` and paste it). `push` prints the Mini App URL, e.g. `https://app123456.tgcloud.ai/`.
3. `TGCLOUD_TOKEN=... npx tgcloud migrate --safe` (creates the tables; `push` alone never touches the database).
4. `node scripts/tg-setup.mjs https://app123456.tgcloud.ai/` sets the bot's menu button and stores the URL for the bot's buttons.
   Optionally set the URL as the Main Mini App in BotFather and store its short name with `npx tgcloud run endpoints/ciConfig '{ miniapp_short: "play" }' --ctx '{ initData: { user: { id: 0 } } }'` so invite links open the app directly.
5. Repo secrets for the workflows (once the repo is public on GitHub): `TGCLOUD_TOKEN`, optional `SOLANA_SECRET_KEY`. Optional CoinGecko key:
   `npx tgcloud run endpoints/ciConfig '{ cg_plan: "demo", cg_key: "..." }' --ctx '{ initData: { user: { id: 0 } } }'` (stored in the app's DB, never echoed).
6. Check: `npx tgcloud webhook` (in sync?), send `/start` to @TrendDraftBot, open the menu button, `npx tgcloud run endpoints/ciTick '{}' --ctx '{ initData: { user: { id: 0 } } }'`.

## Legacy Node/Fly path

`server/`, `Dockerfile`, `fly.toml`, `scripts/simulate.ts` and `test/game.test.ts` are kept and still pass. Build the Mini App for it with
`VITE_BACKEND=node npm run build:web` (the client then speaks the old REST routes). It is no longer the primary deployment: it needs a host,
a bot token in the environment, and long polling, which Serverless makes unnecessary.
