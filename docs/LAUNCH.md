# Launch checklist and hosting

## What needs to run 24/7
One Node process: Express (API + Mini App), the Telegram bot (long polling) and the scheduler (hourly CoinGecko snapshot, lock/commit at 00:00 UTC, scoring at 00:05 UTC, reminders). It needs a **persistent disk** for the SQLite file and must **never sleep**.

## Hosting options (checked 3 Dec 2026)
| Option | Fit | Notes |
|---|---|---|
| **Fly.io Free plan** (recommended) | Best | Always-on `shared-cpu-1x` 512MB machine is about $3.69/month plus a 1GB volume at $0.15/month. The Free plan gives **$5 of usage every month** (card required to unlock the $5; without a card only a $1 credit for 7 days). Free-plan limits: 3 machines, 5GB volumes. If you exceed $5 the whole month is billed pay-as-you-go. Ships here as `Dockerfile` + `fly.toml`. https://docs.fly.io/about/free-plan |
| Oracle Cloud Always Free VM | Free, more work | Real VM that never sleeps, so polling works. Needs a credit card for verification, ARM capacity can be "out of capacity", and idle VMs (<20% CPU/network for 7 days) can be reclaimed. You set up HTTPS yourself. |
| Render free web service | Not suitable as is | Sleeps after 15 idle minutes, no persistent disk, workers/cron are paid. Would need webhook mode + external DB. |
| Koyeb free instance | Not suitable as is | Scales to zero after 1 hour without traffic; card check required. |
| The Grok Bot box | Possible | Persistent Linux box, but it has no stable public HTTPS URL for a Mini App. Use only if a tunnel is set up. |

**Honest note:** there is no genuinely free 24/7 host that needs no card. Fly.io with a card costs about $0 in practice because the $5 monthly credit covers it.

## Deploy on Fly.io (about 10 minutes)
```bash
curl -L https://fly.io/install.sh | sh
fly auth login
fly launch --no-deploy --copy-config --ha=false     # keeps fly.toml, creates the app
fly volumes create data --size 1 --region fra
fly secrets set BOT_TOKEN=... BOT_USERNAME=... PUBLIC_URL=https://<app>.fly.dev
fly deploy --ha=false
fly logs                                            # prints the committer address to fund
```
After the CoinGecko Analyst key arrives: `fly secrets set COINGECKO_API_KEY=... COINGECKO_PLAN=pro`.

## BotFather setup
1. `/newbot` -> name "Trend Draft", username e.g. `TrendDraftBot` -> copy the token (a secret; never paste it in a public place).
2. `/newapp` -> choose the bot, set the URL to `https://<app>.fly.dev`, short name `play`. Set `BOT_USERNAME` and `MINIAPP_SHORT_NAME=play`.
3. Optional: `/setdescription`, `/setabouttext`, `/setuserpic` (use `screenshots-build/card-result.png` as inspiration).

## Fund the Solana committer
On first start the server generates a devnet keypair at `/data/committer-keypair.json` and logs its **public** address. Memos cost ~5000 lamports each, so 0.1 devnet SOL lasts years.
- Devnet SOL: https://faucet.solana.com (needs a GitHub login) -> paste the address.
- The RPC faucet (`requestAirdrop`) is closed on devnet as of 3 Dec 2026, so the web faucet is the way.
- Until funded, commits are queued and retried automatically every 30 seconds; the round data and merkle root are stored, so nothing is lost.
- Mainnet later: send ~0.01 SOL to the committer address and set `SOLANA_CLUSTER=mainnet-beta` (a custom RPC is optional).

## What the owner must provide (nobody else can)
1. **Telegram bot token** from BotFather on his own account.
2. **Hosting account** (Fly.io with a card, or Oracle).
3. **Public GitHub repo** `imilood/trend-draft`: push this repository (`git remote add origin ... && git push -u origin main`).
4. **X account** to post from (and a decision on the handle).
5. **CoinGecko Analyst key** via the Tally form https://tally.so/r/4arjxO (closes 12 Dec). The app already works on the free public API.
6. **Devnet SOL** for the committer address (web faucet needs his GitHub login).
7. Introductions/voice for the **Persian and Armenian communities**, and the **demo video** voiceover.
8. The final **Earn submission** (listings are human-only).
