# Day-by-day plan to the deadline (Superteam Earn "Long Tail", 15 Dec 23:59 UTC = 16 Dec 03:59 Yerevan)

Rounds are named by the UTC day they are about. Picks for round D lock at D 00:00 UTC (04:00 Yerevan) and score at D+1 00:05 UTC. To have about 10 scored rounds before judging, the first real round must be **4 Dec** (or 5 Dec at the latest). 4 Dec needs the bot live before 3 Dec 23:59 UTC; if that slips, 5 Dec still gives 10 rounds (5..14 Dec).

| Date | Goal |
|---|---|
| **3 Dec (today)** | Core loop built and tested locally (done). Milad: BotFather token, hosting account, GitHub repo (see `LAUNCH.md`). Deploy. Post first announcement. |
| **4 Dec** | Round 1 locks 04:00 Yerevan. Seed with 10-30 friends: Milad's own contacts and the Persian/Armenian communities (`GROWTH.md`). Start X build-in-public. Fund the committer on devnet and confirm the first real memo tx. |
| **5 Dec** | First results + result cards go out. Fix any bug found by real users. Ask every player for one friend (referral loop). |
| **6-7 Dec** | Ship the top user-requested fix. Post the first public dataset snapshot ("what trended this week") on X. |
| **8 Dec** | Apply for / paste the CoinGecko Analyst key if received (form closes 12 Dec); switch `COINGECKO_PLAN=pro`. Season 1 ends 10 Dec. |
| **9-10 Dec** | Season 1 results card and "winner" post. Record the 2-minute demo video. |
| **11 Dec** | Season 2 starts. Decide devnet vs mainnet memos (mainnet costs about 0.000005 SOL per memo). |
| **12 Dec** | Analyst key form closes (https://tally.so/r/4arjxO). Freeze features. |
| **13 Dec** | README polish: real screenshots from production, metrics (players, drafts, rounds, on-chain tx links). Final copy of the submission text. |
| **14 Dec** | Round 14 locks; last full day of data. Prepare the Earn submission (Milad submits himself: the listings are human-only). |
| **15 Dec** | Submit before 23:59 UTC (03:59 Yerevan on 16 Dec), ideally by midday. Results 22 Dec. |

## Submission checklist
- Public GitHub repo under `imilood`, README with run-from-README steps.
- Live bot link and Mini App link.
- Demo video (2 min): onboarding -> draft -> lock -> Solana tx on explorer -> result card -> verify in browser.
- Metrics block in README: real players, drafts, rounds, memo tx links, dataset link.
- Honest note about what CoinGecko endpoints are used (`/search/trending`, `/coins/markets`, `/search`) and the data attribution.
