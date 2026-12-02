# Trend Draft design.md (Aave style)

Based on the Refero style https://styles.refero.design/style/e352ec32-830a-4650-b7c2-d32a5f559f7e (full extraction: `refero-e352ec32.md`). "Neon violet threading twilight": a calm, high-contrast fintech surface where one violet does all the work.

Implemented in `web/src/styles.css` (Mini App) and `server/cards.ts` (share cards). Both use the same tokens.

## Principles
1. **One accent: violet `#998eff`.** Used for primary buttons, selected borders, active nav, links, focus. Never for body text and never as a large background wash (only tints at 16-20% opacity).
2. **Pill buttons, radius 20 for cards, no shadows.** Primary CTA is a filled violet pill with Inkwell text; the secondary is a ghost pill with a violet outline. Never two filled buttons side by side. The only shadow is the sanctioned soft ring on floating elements (bottom nav, toast).
3. **Quiet type: Latin weights 400-500, never bold.** Hierarchy comes from size jumps and tight negative tracking (`-0.04em` on headings, `-0.05em` on the big score).
4. **Dual surface.** Dark = Inkwell page with Obsidian cards (Aave's product surface). Light = white page with a lavender wash at the top and Bone cards. The share cards use both at once: lavender wash on top, rounded Obsidian sheet below.
5. **State never relies on colour alone:** every state has a label, icon or text change.

## Themes (follows Telegram `colorScheme`, falls back to the OS; `?theme=light|dark` forces it)
| Token | Dark | Light |
|---|---|---|
| `--bg` page | Inkwell `#0f0f10` | White `#ffffff` (top wash `#ece6ff`) |
| `--card` | Obsidian `#221d1d` | Bone `#f6f7f4` |
| `--card2` (inputs, raised) | `#2b2525` | `#ffffff` |
| `--text` | `#ffffff` | Obsidian `#221d1d` |
| `--mut` / `--mut2` | Ash `#bcbbbb` / Pewter `#8f8e8e` | Iron `#636161` / `#6f6d72` (a darker Graphite, 4.5:1+) |
| `--acc` (fills) | Violet `#998eff` | Violet `#998eff` |
| `--acc-ink` (violet text/icons) | `#998eff` | `#5a4bdb` (darker, 6:1 on white; `#998eff` is only 2.7:1) |
| `--on-acc` (text on violet) | Inkwell `#0f0f10` | Inkwell `#0f0f10` |
| `--acc-soft` | `rgba(153,142,255,.16)` | `rgba(153,142,255,.20)` |
| `--line` hairline / `--line-strong` | `rgba(255,255,255,.10)` / `#636161` | `rgba(34,29,29,.10)` / Ash `#bcbbbb` |

## The one deliberate deviation: a muted state set
Aave allows a single accent, but a game needs hit / miss / rank / streak. These four are desaturated and sit at similar lightness to the violet so they read as part of the same family. They are used for **text, small tags and 14-16% tinted pills only**, never for buttons or big fills.

| State | Dark (on `#0f0f10` / `#221d1d`) | Light (text on white/Bone) | Tint (dark / light) | Used for |
|---|---|---|---|---|
| hit (trended) | sage `#86c9ad` | `#2f7a5e` | `rgba(134,201,173,.14)` / `rgba(47,122,94,.12)` | "Trended", price up, live hit tag, success toast |
| miss | rose `#d08f94` | `#a8454f` | `rgba(208,143,148,.14)` / `rgba(168,69,79,.10)` | "Did not trend", price down, error toast |
| gold / rank | `#dcc17f` | `#8a6a1c` | `rgba(220,193,127,.16)` / `rgba(176,138,40,.16)` | rank 1 badge. Rank 2 and 3 use neutrals Ash `#bcbbbb` and Pewter `#8f8e8e` |
| streak | peach `#e0a584` | `#b0582c` | `rgba(224,165,132,.16)` / `rgba(176,88,44,.12)` | streak pill and bonus |

Rules: always pair with text or an icon (Trended / Miss, flame icon for streak); never use these as the primary CTA colour; never add a fifth hue.

## Typography
| Role | Latin | Persian (`lang=fa`) |
|---|---|---|
| Family | **Inter** (OFL, close to Aave Repro's neutral geometric feel; self-hosted via `@fontsource/inter`) | **Vazirmatn** (OFL, `@fontsource/vazirmatn`) |
| Body / strong / headings | 400 / 500 / 500 | 500 / 600 / 600 (thin strokes stay legible) |
| Letter spacing | headings `-0.04em`, big score `-0.05em`, UI `-0.01em` | `0` (never track Arabic script) |
| Fallbacks | Noto Sans Armenian (Armenian UI), system-ui | Inter for digits/Latin |
| Sizes | h1 32, onboarding h1 34, score 64, section 17, body 15, secondary 14, meta 13, tags 12 | same |
No unlicensed font is shipped (Aave Repro is proprietary, so it is not used). Cards use static instances of Inter (opsz 14 and a 32 "Display" cut) plus Vazirmatn Medium/SemiBold: see `assets/fonts/README.md`.

Deviation from Aave's scale: Aave says body 14-18px; on a phone the meta line and tags go down to 13 and 12px.

## Shape, spacing
- Radius: cards 20, featured card 24, inputs 20, badges/tags/rank chips 8, chips and buttons and pills 1584 (full), slots 20.
- Spacing: 8px base. Screen padding 16, card padding 20, gap between list rows 8, section gap 14.
- Bottom nav: floating pill (radius 1584) inset 12px from the bottom, the only element with the soft ring shadow (`0 0 0 1px` hairline plus `0 6px 20px` at 5% in light / 35% in dark).

## Components
- **Primary button:** 52px tall, pill, violet fill, Inkwell text, weight 500. Disabled: card fill, Pewter text.
- **Ghost button:** transparent, 1px violet border, `--acc-ink` text.
- **Chip (tabs):** pill, 1px strong hairline; selected = violet fill with Inkwell text.
- **Coin row:** card (radius 20), avatar, name + symbol (symbol in muted), meta line, violet tag for trending rank (flame icon), outlined plus button; selected = violet 1px border, soft violet fill, filled check.
- **Pick slot:** radius 20, dashed strong hairline when empty, solid violet border with card fill when filled.
- **Tag/badge:** radius 8, 12px, violet-soft background (hit tag uses the hit tint).
- **Rank badge:** 30px, radius 8; 1st gold, 2nd Ash, 3rd Pewter, others neutral.
- **Toast and nav:** floating, soft ring, no fill colour for state; the icon takes the hit/miss colour.
- **Onboarding icon:** 88px radius-24 violet-soft tile with a 1.5px line icon (trend, target, lock). No emoji anywhere.

## Share cards (1080x1350 PNG, `server/cards.ts`)
- Lavender wash (white to `#ece6ff`) with the "Trend Draft" wordmark in Obsidian + violet-ink, outlined date pill, big score in Inter Display 500 (`-10` tracking) and pills for hits / streak / perfect / season rank.
- Hard edge into a rounded Obsidian sheet (radius 56) holding Inkwell rows (radius 44) with coin logo, name, state text in hit/miss colour and points.
- CTA is a filled violet pill with Inkwell text; the bot handle sits to its right. Footer: "Free to play · no money · picks committed on Solana" and "Data by CoinGecko".
- The sealed draft card hides picks behind violet "?" circles until the 00:00 UTC cutoff.

## RTL notes
`html[dir=rtl]` is set from the Telegram language; layout uses logical properties (`inset-inline`, `margin-inline`). Numbers, prices and percentages are wrapped in `<bdi>` so `+0.6%` does not flip. Hash/memo strings are forced LTR.

## Do / Don't (checklist for new UI)
- Do use `var(--acc)` only on actions and selection; use `--acc-ink` for violet text.
- Do keep weights 400-500 (Persian 500-600). Don't use 600+ for Latin.
- Don't add shadows to cards or buttons. Don't add a second accent. Don't use emoji for icons.
- Don't use state colours for large fills or buttons, and don't show state by colour alone.
