# Hosting on Cloudflare Workers (live at https://play.funway.site)

- `worker/index.js`: Worker. Static Mini App (assets binding, SPA), `POST /api/<endpoint>` (Telegram initData HMAC verified, `x-tg-init-data` header), `POST /bot` (Telegram webhook, `X-Telegram-Bot-Api-Secret-Token` checked), `/healthz`, Cron Trigger every 10 minutes (`*/10 * * * *`) running `tick()`.
- `worker/sdk.js` / `sdk-db.js`: D1 + Bot API implementation of the `sdk` module, so `tgcloud/` endpoints, handlers and lib run unchanged.
- `node worker/build.mjs` bundles `worker/dist/worker.js` and emits `worker/schema.sql` (from `tgcloud/schema.js`).
- `node worker/gen-deploy.mjs schema|deploy` generates a script for the Cloudflare MCP `execute` tool (env `D1_ID`, `ZONE_ID`); output holds secrets, keep it in `.secrets/`.
- `node scripts/tg-setup-worker.mjs https://play.funway.site` sets webhook + menu button.
- Secrets (Worker): `BOT_TOKEN`, `WEBHOOK_SECRET` (local copies in `.secrets/`). D1 database `trend-draft`. kv `app_url` = Mini App URL.
- Solana memos: the Worker cannot sign; pending memos stay "posting to Solana" until a committer posts them (scripts/ci-tick.ts path, needs the funded devnet wallet).
