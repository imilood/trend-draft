# Superteam Long Tail: Consumer Apps (CoinGecko data): submission answers

Deadline: 2026-12-15 23:59 UTC. Fill the form with the text below. Do not put any real secret anywhere in the form.

## Links
- GitHub repo: (pending: Cursor GitHub tools cannot create the repo or push; local history is ready at 763216e)
- Team X: [@miloodk](https://x.com/miloodk)
- Live app: https://play.funway.site (open via Telegram) and https://t.me/TrendDraftBot
- Demo video (≤3 min): (YouTube/Loom/X link, file: trend-draft-demo.mp4, 2:08)
- Channel: https://t.me/trenddraft

## Project name
Trend Draft

## One-line pitch
A free Telegram game where you guess which coins will trend on CoinGecko: pick 3, lock, and learn exactly why you scored.

## Description
Crypto newcomers see thousands of coins and have no safe way to build intuition about what the market is paying attention to. Trend Draft turns CoinGecko's trending list into a 10-second daily habit inside Telegram. You pick 3 coins for a contest (hourly, 4-hour, daily or weekly). At the cutoff your picks are locked and sealed. When the round ends, every coin that appeared on CoinGecko's trending list scores points (+100, plus rank and rare-pick bonuses), and a results screen explains where each point came from. Leaderboards per contest, streaks and one-tap invites make it social. No wallet, no money, no gambling.

A newcomer can use it without help: a 4-step intro explains the game with a worked example, and the home screen shows a Pick → Lock → Results tracker with a countdown and one main button.

## How CoinGecko data drives the product
CoinGecko is the source of truth for the whole game:
- `GET /search/trending`: snapshotted on a schedule (Cloudflare cron). A coin "trended" in a round if it shows up in a snapshot inside the round window; its best rank sets the rank bonus. Every score in the app is derived from these snapshots.
- `GET /coins/markets`: the pick screen (logo, price, 24h change, market-cap rank) and the "Top coins" and "Big movers" lists.
- `GET /search`: pick any coin by name or symbol.
Nothing in the product works without this data, and the results screen shows the trending rank behind each point.

## How Solana is used
Each round's sealed picks form a Merkle tree (leaf = sha256 of date, user, sorted coin ids and a nonce). The root is posted on Solana with the Memo program when the round locks (`td1:<round>:<players>:<root>`), and a hash of the final results is posted after scoring (`td1r:...`). That makes picks provable: a player can press "Verify my picks" and the browser recomputes the root from their Merkle proof, and anyone can compare it with the memo on-chain. Transactions are signed inside the Cloudflare Worker with WebCrypto Ed25519 and a hand-built transaction (`worker/solana.js`), on devnet.

The committer wallet `CrW19DFX7vgUoDJSAEAuH78UULRp8rSf3ZseUbLyz9Nk` is funded on devnet. Real, finalized memo transactions:

- Daily results (2026-12-04), memo `td1r:2026-12-04:bed1f5490aead9337b9b1d66dcdd7ead07f127216ac3b20efcfcee825824452f`: https://explorer.solana.com/tx/MrEFjVwJ2w5W4s1Ypo7Lxj284LcT4fxTj82DevzyCnNdcA5Teibqokm11EV5MhFauVd8JAhdExhg1YXi57e4nCi?cluster=devnet
- Daily picks lock, memo `td1:2026-12-04:2:d740e0d0fa6a4e25ce120e3e2b58407aecfd91cff448be68ff3c2163bb121c9b`: https://explorer.solana.com/tx/3VPMJfUtGG5LYahe7QsPzL8Mqma6Rug9F6cdHwSoeSc3K8MBCHW2vfRsKK5fDD63CLUi5qNGe6yvZLdBg3JBRZeb?cluster=devnet
- Hourly (2026-12-03 12:00 UTC) [lock](https://explorer.solana.com/tx/3EAMniA8KHprf2MUvJF6cC5edexULkewjUsQQjWzDffnG55UE4WuUSknR7zQ9LEgb1oMJ847UTAkqJxwYVzLSmtB?cluster=devnet) and [results](https://explorer.solana.com/tx/4pTZ9nYiJ68UJBDkSmYc7CjG64CZrPFYNtism11eTfNDgfYn877rVZTTCqxduZJwcgYt34Pzs5W9RvtyiK1m8gWT?cluster=devnet)

These are the hashes already stored for those scored rounds, not fabricated results.

## Feedback on CoinGecko API / the track (optional)
- `/search/trending` is perfect for a game, but it has no history. We snapshot it ourselves; a historical trending endpoint would remove that need.
- Free-tier rate limits are fine for a Mini App with caching, but a demo key for hackathon teams would make hourly contests safer.
- The `thumb`/`large` logo URLs made a big difference to how understandable the app is for newcomers.

## Pre-submit checklist
- [ ] Push repo public (secret audit of history + working tree is clean; blocked on GitHub create/push capability, see notes)
- [x] Fund committer wallet, post real memos, explorer link in README + this file + re-record the proof scene (`EXPLORER_URL=https://explorer.solana.com/tx/MrEFjVwJ2w5W4s1Ypo7Lxj284LcT4fxTj82DevzyCnNdcA5Teibqokm11EV5MhFauVd8JAhdExhg1YXi57e4nCi?cluster=devnet node scripts/demo-video.mjs`)
- [ ] Upload demo video, paste link
- [ ] Submit the form
