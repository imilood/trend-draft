# Trend Draft

**Predict what will trend on CoinGecko tomorrow.** A free-to-play Telegram Mini App + bot. Every day you draft 3 coins you think will appear on CoinGecko's trending list the next day. Everyone's picks are locked at 00:00 UTC and **fingerprinted on Solana**, so nobody (including us) can change them afterwards. No money, no wallet, no gambling.

> **Hosting update:** the primary deployment is now **Telegram Serverless** (free, built into Telegram): the backend lives in `tgcloud/`, the Mini App
> is hosted by Telegram at `https://app<id>.tgcloud.ai/`. See [docs/SERVERLESS.md](docs/SERVERLESS.md). The Node/Express/Fly code in `server/` is the legacy path and still works.

Built for the Superteam Earn x CoinGecko "Long Tail" hackathon. Data by [CoinGecko](https://www.coingecko.com).

| Draft | Locked + proof | Result card |
|---|---|---|
| ![draft](docs/screenshots/04-draft-picked.png) | ![live](docs/screenshots/07-live-result.png) | ![card](docs/screenshots/card-result.png) |

More screenshots: [`docs/screenshots/`](docs/screenshots) (onboarding, search, boards, invite, Persian RTL, Armenian, Telegram light theme, all three share cards). Product spec: [`docs/SPEC.md`](docs/SPEC.md). Plan: [`docs/PLAN.md`](docs/PLAN.md). Growth: [`docs/GROWTH.md`](docs/GROWTH.md). Launch + hosting: [`docs/LAUNCH.md`](docs/LAUNCH.md). Design system (Aave style, dark + light, Persian RTL): [`design/DESIGN.md`](design/DESIGN.md).

## How CoinGecko is used
| Endpoint | Used for |
|---|---|
| `GET /search/trending` | **The scoring source.** Snapshotted every hour (HH:02 UTC) into SQLite; a coin "trended" on a UTC day if it appeared in any snapshot that day (best rank counts for the rank bonus). |
| `GET /coins/markets` | Coin universe (top 250 + trending): name, logo, price, 24h change, market-cap rank for the draft screen. |
| `GET /search` | Pick any coin by name or symbol. |

The hourly snapshots are exposed as an open dataset: `/api/dataset/trending/<YYYY-MM-DD>` (JSON) and `/api/dataset/trending.csv`. Works on the free public API (no key); set `COINGECKO_API_KEY` and `COINGECKO_PLAN=demo|pro` for a Demo/Analyst key. The client throttles, caches and retries on 429.

## How Solana is used
At the cutoff the server builds a Merkle tree over all players' sealed picks (leaf = `sha256("td1|date|userId|sortedCoinIds|nonce")`, sorted-pair sha256 parents) and posts the root with the **Memo program**:

```
td1:2026-12-05:42:9f2c...   (round date, number of players, merkle root)
td1r:2026-12-05:ab31...     (after scoring: hash of the final results)
```
Each player can press **Verify my picks** in the Mini App: the browser fetches their proof and recomputes the root with WebCrypto. Anyone can call `GET /api/verify/<date>` to check that the memo on-chain equals the database. Devnet by default, `SOLANA_CLUSTER=mainnet-beta` for mainnet. If the committer has no funds the commit is queued and retried (a late commit is flagged).

## Quick start (judges: nothing to sign up for)
Requires Node >= 22.13 (uses the built-in `node:sqlite`).
```bash
git clone <this repo> && cd trend-draft
npm install
npm test                  # scoring rules, merkle proofs, calendar maths
npm run simulate          # offline end-to-end: 12 fake players x 3 days, locks, merkle proofs, scoring, boards
npm run build:web
cp .env.example .env      # defaults are fine for local use
COINGECKO_OFFLINE=1 DEV_AUTH=1 SOLANA_DISABLED=1 npm start
# open http://localhost:8787/?dev=1:Alice   (DEV_AUTH lets a browser act as a test user without Telegram)
```
Drop `COINGECKO_OFFLINE=1` to use the live CoinGecko API. `npm run screenshots` regenerates the screenshots with headless Chrome (`CHROME_PATH` if not in `/usr/bin`).

## Run the real bot
1. Create a bot with [@BotFather](https://t.me/BotFather), put `BOT_TOKEN`, `BOT_USERNAME`, `PUBLIC_URL` (HTTPS) in `.env`. In BotFather `/newapp` point the Mini App at `PUBLIC_URL`.
2. `npm run build:web && npm start`. The committer address is printed; fund it with devnet SOL at https://faucet.solana.com.
3. Deploy: see [`docs/LAUNCH.md`](docs/LAUNCH.md) (`Dockerfile` and `fly.toml` included).

Bot commands: `/start /play /today /results /board [season] /invite /mute /unmute /help`.

## Game rules (short)
+100 per coin that trends, +50/+30/+10 for rank 1-3/4-7/8+, contrarian bonus up to +50% for coins few players picked (needs >= 5 players), +50 perfect draft, +10 per streak day (max +50), +30 per invited friend (max 10). See [`docs/SPEC.md`](docs/SPEC.md).

## Project layout
```
server/   api.ts bot.ts rounds.ts scheduler.ts game.ts merkle.ts solana.ts coingecko.ts cards.ts db.ts auth.ts
web/      React + Vite Mini App (en/fa/hy)
scripts/  simulate.ts screenshots.ts
test/     vitest unit tests
docs/     spec, plan, growth, launch
```

## Security notes
Telegram `initData` is verified with HMAC (7-day window). `DEV_AUTH` must stay off in production. Secrets only come from environment variables; `.env` and the committer keypair are git-ignored.

## Credits and license
MIT. Data by CoinGecko. Fonts: Inter and Vazirmatn (SIL OFL, see `assets/fonts` and `design/DESIGN.md`).
