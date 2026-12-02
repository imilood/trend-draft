# Growth plan: real users in about 10 days

Goal: **150+ registered players, 60+ playing at least 3 days** before judging. Real numbers beat big claims, so everything below is organic and non-spammy. The game is free and has no money, so it is easy to share in communities that ban promotions of gambling.

## The loop that does the work
1. A player finishes a round and receives a **result card** (PNG) in their Telegram chat from the bot, with a one-tap "Share result" button.
2. The share link is `t.me/<bot>/<app>?startapp=ref_<code>`: opening it registers the friend as invited.
3. The inviter earns +30 season points when the friend plays the first round (cap 10 friends). Points are visible on the Invite tab.
4. The **sealed draft card** ("I sealed a draft", picks hidden until 00:00 UTC) is a teaser people can post before the cutoff.
5. Adding the bot to a group: `/board` shows the group's leaderboard image, `/play` gives a deep link. Group chats compete naturally.

## Week plan
| Day | Action |
|---|---|
| Launch day | Post in 3-5 crypto Telegram groups where Milad is already a member (not cold spam). Message ~20 friends directly with the link. |
| Every day | One X post: yesterday's top-trending coins + the best player's score card + the link ("Data by CoinGecko"). |
| Every day | One tweet reply or quote under CoinGecko's own trending posts when relevant, never a hard sell. |
| Day 3 | "Trending dataset" post: link to `/api/dataset/trending.csv` as an open dataset. Tag CoinGecko and Superteam. |
| Day 5 | Leaderboard shout-out: top 3 players by name (with consent) + a small "challenge a friend" call. |
| Day 7 | Season 1 winner post and Season 2 kickoff. |

## Communities
- **Persian crypto Telegram/X communities**: Milad knows them. Use the Persian UI (`?lang=fa` is automatic from Telegram's language). Post the Persian explanation, not an English ad. Ask admins before posting.
- **Armenian crypto/dev communities** (Milad lives in Armenia): the Armenian UI is built in. Offer to demo the game live at a meetup or in a local group.
- **Superteam / CoinGecko builder channels**: share progress, ask for feedback (not votes).
- **Telegram Mini App directories and lists**: submit the app to free listings once there are some real players.
- Always say plainly: free, no money, no wallet, picks are verifiable on Solana.

## Message templates
**English (X / groups)**
> Pick 3 coins you think will be on CoinGecko's trending list tomorrow. Free, 30 seconds a day, your picks are fingerprinted on Solana so nobody can cheat. Yesterday's best score: {score}. Play: {link}  (Data by CoinGecko)

**Persian**
> هر روز ۳ کوین انتخاب کن که فکر می‌کنی فردا توی لیست ترند کوین‌گکو می‌آیند. رایگان، ۳۰ ثانیه، و انتخاب‌هات روی سولانا ثبت می‌شه که کسی تقلب نکنه. بازی: {link}

**Armenian**
> Ամեն օր ընտրիր 3 մետաղադրամ, որոնք վաղը կլինեն CoinGecko-ի թրենդային ցանկում։ Անվճար է, 30 վայրկյան, ընտրությունները գրանցվում են Solana-ում։ {link}

## X build-in-public (6 posts)
1. Why: "CoinGecko's trending list is a mood ring for the market. I'm building a free game to predict it."
2. Screenshot of the draft screen.
3. How cheating is prevented: Merkle root on Solana, with the explorer link.
4. First real round results + a card.
5. Dataset drop: hourly trending snapshots as CSV.
6. Season 1 results and what players asked for.

## Metrics to track (in the app's `/api/public/summary`)
players, drafts, scored rounds, snapshots, on-chain tx links. Screenshot these for the submission.
