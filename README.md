# Trend Draft

**Guess which coins will trend on CoinGecko.** A free Telegram Mini App game for crypto newcomers: pick 3 coins, wait for the round to lock, and see exactly why you scored. No wallet, no money, no gambling.

- **Play:** https://t.me/TrendDraftBot (Telegram) · web build: https://play.funway.site (open it from Telegram, it needs Telegram's sign-in)
- **Channel:** https://t.me/trenddraft
- **Built for:** Superteam Earn x CoinGecko "Long Tail" hackathon, Consumer Apps track. Data by [CoinGecko](https://www.coingecko.com).
- **Demo video:** see the submission page (also reproducible with `node scripts/demo-video.mjs`).

| Intro | Home: Pick, Lock, Results | Pick 3 coins |
|---|---|---|
| ![intro](docs/screenshots-v2/01-onboarding.png) | ![home](docs/screenshots-v2/02-home.png) | ![pick](docs/screenshots-v2/03-pick.png) |

| Why you scored | Leaderboard | Invite |
|---|---|---|
| ![results](docs/screenshots-v2/04-results.png) | ![board](docs/screenshots-v2/05-leaderboard.png) | ![invite](docs/screenshots-v2/06-invite.png) |

(Screenshots use simulated players. Light theme: `docs/screenshots-v2/07-home-light.png`.)

## How to play (3 steps)
1. **Pick** 3 coins you think will show up on CoinGecko's trending list. Choose a contest: hourly, 4-hour, daily or weekly.
2. **Lock**: at the cutoff your picks are sealed and a fingerprint of everyone's picks is written to Solana, so nobody can change them.
3. **Results**: each coin that trended earns +100, plus rank and rare-pick bonuses. The results screen lists where every point came from. Invite friends for +30 points each.

## How CoinGecko is used
CoinGecko is the game's source of truth. Nothing is scored without it.

| Endpoint | Used for |
|---|---|
| `GET /search/trending` | **Scoring source.** Snapshotted on a schedule; a coin "trended" in a round if it appeared in a snapshot inside that round's window (best rank feeds the rank bonus). |
| `GET /coins/markets` | Coin list for the pick screen: name, logo, price, 24h change, market-cap rank. |
| `GET /search` | Pick any coin by name or symbol. |

The hourly snapshots are the dataset behind every score. The client caches, throttles and retries on 429. It works on the free public API; set `COINGECKO_API_KEY` + `COINGECKO_PLAN=demo|pro` for a key.

## How Solana is used
When a round locks, the app builds a Merkle tree over all sealed picks (leaf = `sha256("td1|date|userId|sortedCoinIds|nonce")`) and posts the root with the **Memo program**:

```
td1:<round>:<players>:<merkle root>     at lock
td1r:<round>:<results hash>             after scoring
```
Players press **Verify my picks** and the browser recomputes the root with WebCrypto from their proof. Anyone can read the memo from the chain and compare it. Devnet by default (`SOLANA_CLUSTER`).

Transactions are signed with WebCrypto Ed25519 (`worker/solana.js`) and posted to Solana devnet. Committer wallet: [`CrW19DFX7vgUoDJSAEAuH78UULRp8rSf3ZseUbLyz9Nk`](https://explorer.solana.com/address/CrW19DFX7vgUoDJSAEAuH78UULRp8rSf3ZseUbLyz9Nk?cluster=devnet).

Verified devnet memos (finalized, memo program, matching database hashes):
- Results for the daily round on 2026-12-04: [`td1r:2026-12-04:bed1f549…`](https://explorer.solana.com/tx/MrEFjVwJ2w5W4s1Ypo7Lxj284LcT4fxTj82DevzyCnNdcA5Teibqokm11EV5MhFauVd8JAhdExhg1YXi57e4nCi?cluster=devnet)
- Picks locked for that round: [`td1:2026-12-04:2:d740e0d0…`](https://explorer.solana.com/tx/3VPMJfUtGG5LYahe7QsPzL8Mqma6Rug9F6cdHwSoeSc3K8MBCHW2vfRsKK5fDD63CLUi5qNGe6yvZLdBg3JBRZeb?cluster=devnet)
- Hourly contest (2026-12-03 12:00 UTC) lock and results: [lock](https://explorer.solana.com/tx/3EAMniA8KHprf2MUvJF6cC5edexULkewjUsQQjWzDffnG55UE4WuUSknR7zQ9LEgb1oMJ847UTAkqJxwYVzLSmtB?cluster=devnet), [results](https://explorer.solana.com/tx/4pTZ9nYiJ68UJBDkSmYc7CjG64CZrPFYNtism11eTfNDgfYn877rVZTTCqxduZJwcgYt34Pzs5W9RvtyiK1m8gWT?cluster=devnet)


## Architecture
```
Telegram client ── Mini App (React/Vite, web/) ──POST /api/<endpoint>──┐
Telegram Bot API ── webhook POST /bot ─────────────────────────────────┤
                                                                       ▼
                         Cloudflare Worker (worker/index.js)  ── D1 (SQLite)
                          · verifies Telegram initData (HMAC)    ── cron every 10 min:
                          · endpoints + bot handlers (tgcloud/)      CoinGecko snapshot, lock, score,
                          · channel gate, invites, contests          Solana memos (worker/solana.js)
```
The game code in `tgcloud/` is plain JS over a small DB/SDK interface. It runs on Cloudflare Workers + D1 (`worker/`), and the same code also runs on Telegram Serverless (`tgcloud.jsonc`, see [docs/SERVERLESS.md](docs/SERVERLESS.md)) and on a local SQLite shim (`scripts/tgcloud-local/`). `server/` is an older Node/Express version kept for reference.

## Run it locally (no accounts needed)
Node >= 22.13.
```bash
git clone <this repo> && cd trend-draft
npm install
npm test                                  # 31 tests: scoring, merkle proofs, contests, bot flows
npm run build:web
npm run simulate:serverless               # offline end-to-end: simulated players, locks, proofs, scoring
cp .env.example .env
# local server with bundled CoinGecko fixtures; open http://localhost:18431/?dev=1:Alice
PORT=18431 TG_LOCAL_DB=/tmp/td.sqlite npm run dev:serverless
```

## Deploy your own (Cloudflare Workers, free plan)
1. Create a bot with [@BotFather](https://t.me/BotFather), a D1 database, and a Worker named `trend-draft`.
2. `npm run build:web && node worker/build.mjs` bundles `worker/dist/worker.js` and `worker/schema.sql`.
3. Apply `worker/schema.sql` and `worker/migrations/*.sql` to D1; deploy the bundle with assets from `web/dist`.
4. Worker secrets: `BOT_TOKEN`, `WEBHOOK_SECRET`, optional `SOLANA_SECRET_KEY` (JSON array, devnet committer). Cron: `*/10 * * * *`.
5. `BOT_TOKEN=… WEBHOOK_SECRET=… node scripts/tg-setup-worker.mjs https://your-domain` sets the webhook and menu button. Details: [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

Configuration is in [`.env.example`](.env.example). It lists every variable and contains no secrets.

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
