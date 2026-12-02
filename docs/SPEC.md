# Trend Draft: product spec

**One line:** every day, draft 3 coins you think will be on CoinGecko's trending list tomorrow. Free, no wallet, no money. Your picks are fingerprinted on Solana so the game cannot be rigged.

## Why it exists
CoinGecko's `/search/trending` list is a real-time signal of what the market is curious about. Predicting it is a 30-second daily habit that teaches newcomers how to read market attention, and the hourly snapshots we store are a small open dataset.

## Player loop (all inside a Telegram Mini App)
1. **Draft**: pick exactly 3 coins for tomorrow (UTC). Tabs: Trending now, Big movers, Top coins, Search (any CoinGecko coin). Picks can be changed until the cutoff.
2. **Lock + commit** at 00:00 UTC: the server freezes all picks, builds a Merkle tree (one leaf per player: `sha256("td1|date|userId|sortedCoinIds|nonce")`) and posts the root in a Solana Memo transaction: `td1:<date>:<players>:<root>`.
3. **Live**: during the day the app shows which of your picks are trending right now.
4. **Score** at 00:05 UTC next day from the stored hourly trending snapshots of that UTC day. A results hash is also posted on-chain (`td1r:<date>:<hash>`).
5. **Share + invite**: PNG result cards, a sealed draft card ("?" until the cutoff, so friends cannot copy picks), referral links.

## Scoring (`server/game.ts`, unit tested)
| Rule | Points |
|---|---|
| Coin appeared on the trending list at least once that UTC day | +100 |
| Best rank 1-3 / 4-7 / 8+ | +50 / +30 / +10 |
| Contrarian bonus: hit points x 0.5 x (1 - share of players who picked it). Only when the round has >= 5 players | up to +50% |
| Perfect draft (3/3) | +50 |
| Streak: each consecutive day with >= 1 hit after the first | +10 (cap +50) |
| Referral: invited friend plays their first round | +30 season points (max 10 friends per season) |

Leaderboards: daily, and weekly seasons (Season 1 = 4-10 Dec 2026, Season 2 = 11-17 Dec).

## Trust model
- The server cannot change anyone's picks after the cutoff without breaking the on-chain root. Each player can re-verify their own inclusion proof **in the browser** (WebCrypto), and anyone can fetch `/api/verify/<date>` to compare the database with the on-chain memo.
- Raw data is public: `/api/dataset/trending/<date>` (JSON) and `/api/dataset/trending.csv` (hourly CoinGecko trending snapshots, attribution "Data by CoinGecko").

## Non-goals (on purpose)
No stakes, no prizes of monetary value, no token, no wallets. Not gambling.

## Newbie onboarding
3 onboarding slides in plain language, one screen to play, English / Persian (RTL) / Armenian UI chosen from the Telegram language, bot `/help` explains scoring in 8 lines.

## Architecture
Node 22+/TypeScript, Express, grammY (long polling), SQLite (`node:sqlite`), React + Vite Mini App, resvg for share cards, `@solana/web3.js` for Memo transactions. A single process runs API, bot and an idempotent 30-second scheduler (`server/scheduler.ts`), so it survives restarts and catches up on missed locks/scoring.
