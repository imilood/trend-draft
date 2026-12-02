# Style shortlist for Trend Draft (from styles.refero.design, 1,341 styles scanned on 3 Dec 2026)

Milad's pick: **Aave** https://styles.refero.design/style/e352ec32-830a-4650-b7c2-d32a5f559f7e (full notes: `refero-e352ec32.md`).

| # | Style | Vibe | Key colors / fonts | Fit for Trend Draft |
|---|---|---|---|---|
| 0 | **Aave** (his pick) | "neon violet threading twilight": lavender noon into a near-black product surface | Aave Violet `#998eff`, Obsidian `#221d1d`, Inkwell `#0f0f10`, Bone `#f6f7f4`. Aave Repro, weights 400-500, tracking -3.6px at 72px. Radius 20 (cards), 1584 (pill CTA). No shadows | Elegant, readable, and genuinely dual light/dark, which matches Telegram themes, and the violet matches our current brand. But it is a calm fintech look, not playful: thin weights, one accent only ("never add a second hue"), no shadows. We need hit/miss/gold colors, so the rule has to be broken anyway. |
| 1 | **Duolingo** (light, "Green playground with thick marker outlines") https://styles.refero.design/style/95b472c5-fc07-46a8-a11f-c5432e290fcd | Gamified, tactile, pressable | Green `#58cc02`, Lime `#a5ed6e`, Macaw blue `#1cb0f6`, navy `#042c60`. din-round / Nunito, weights 500/700, radius 12, thick outlines and 3D bottom edge on buttons | Most game-like and the best for newbies; rounded bold type reads well and is friendly with Persian (use Vazirmatn). Con: light only, green collides with our "hit" color, and it risks looking like a Duolingo clone. |
| 2 | **Phantom** (dusk) https://styles.refero.design/style/80028bf5-0c05-43a4-8c9e-b98750d610bd | "Lavender dreamscape with a violet ghost": pastel world that flips to midnight violet, friendly mascot | Midnight Violet `#3c315b`, Lavender `#e2dffe`, Ghost Lilac `#ab9ff2`, Cornflower `#4a87f2`, Cream `#ffffc4`, Blush `#ffdadc`, Mint `#2ec08b`. Phantom face weight 350/400 (fallback Inter). Radius 24 cards, 100 pills | Closest to his Aave pick but friendlier. Light and dark both native, same violet family as our cards and the Solana feel, and a built-in set of pastel accents that can carry hit/miss/rank states. Con: weight 350 is too thin on small phone screens and in Persian, so use 400-600. |
| 3 | **Rainbow** https://styles.refero.design/style/1680693c-aed8-47e8-917a-04eb89497b09 | "Rainbow candy floating on cotton-candy sky": toy-store crypto | Ink `#0f101a`, Tangerine `#ff8a00`, Hot Pink `#ff54bb`, Sky `#99eeff`, rainbow gradients. SF Pro Rounded 600-900 (substitute Nunito). Radius 32, pills 50 | Most fun and memorable, great for share cards. Con: light-mode only, needs 3D/mascot illustrations we don't have, and SF Pro Rounded is not licensed for web. |
| 4 | **Whop** https://styles.refero.design/style/9eeab5f0-eece-4898-a1d2-2db48ac2bc7d | "Bold sticker on cream paper" | Ember Orange `#fa4616` with hard shadow `#b62600` (3px offset), Carbon `#202020`, Mist `#f9f9f9`. acidGrotesk (substitute Space Grotesk 700) + Inter. Radius 8-24 | Punchy and memorable, with a good tactile button. Con: one orange only, light only, less "crypto/Solana", and a bit loud for dense leaderboards. |

Also seen but not shortlisted: Discord (dark, game-world, Blurple), Lego (primary colors, toy), Solana (neon aurora on black, dark only), Uniswap (pink confetti), Family (cream storybook wallet).

## Recommendation (honest)
**Don't use Aave as-is; use Phantom (dusk) as the base, and borrow Duolingo's tactile feel for buttons and cards.**
- Aave's rules (weights 400-500, a single accent, no shadows, no second hue) make it classy but not fun, and a game needs extra colors for hit, miss, gold and streak. We would break its own rules immediately.
- Phantom keeps what he liked in Aave (violet, pills, a dark-to-light mood) but adds friendly pastel accents and a 24px rounded shape. It works in both Telegram themes.
- From Duolingo, take the pressable 3D bottom edge on the main button and the thick outlined slots so that picking a coin feels like a game.
- Fonts: Inter (or Nunito for display) for Latin, Vazirmatn for Persian; keep weights 500-700 for legibility, not 350.
- If he wants one pure style, choose Phantom over Aave. If he wants the most playful, choose Duolingo (and recolor the accent to violet to avoid the clone look).

## Files
- `refero-e352ec32.md`: full extraction of the Aave page (palette, type, radii, spacing, shadows, guidelines, tokens) plus its "Give your AI design taste" block.
- `previews/*-refero.jpg`: Refero's own preview image per style (1440x900).
- `previews/tiles-comparison.png`: my side-by-side mock of the Trend Draft draft screen in each style (approximation using fallback fonts, not the real brand fonts). Source: `previews/tiles.html`.
- `candidates/*.txt`: page text for each style.
- No redesign was applied to the app.
