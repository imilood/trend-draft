// Shareable PNG cards (SVG -> PNG with resvg). 1080x1350 portrait, looks good in Telegram chats and on X.
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { config } from './config.ts';
import * as R from './rounds.ts';
import { now, cutoffMs } from './clock.ts';
import type { RoundScore } from './game.ts';

const FONT_DIR = path.resolve(import.meta.dirname, '../assets/fonts');
const fontFiles = ['BeVietnamPro-Regular.ttf', 'BeVietnamPro-Bold.ttf', 'BeVietnamPro-ExtraBold.ttf'].map((f) => path.join(FONT_DIR, f)).filter((f) => fs.existsSync(f));
const W = 1080, H = 1350;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
const fmtDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

// --- coin logos: fetch once, cache on disk, inline as data URI (resvg cannot fetch URLs, and cannot decode webp) ---
const logoDir = path.resolve(path.dirname(config.dbPath), 'logos');
const logoMem = new Map<string, string | null>();
async function logoDataUri(coin: { id: string; thumb: string | null }): Promise<string | null> {
  if (logoMem.has(coin.id)) return logoMem.get(coin.id)!;
  let uri: string | null = null;
  try {
    fs.mkdirSync(logoDir, { recursive: true });
    const f = path.join(logoDir, coin.id.replace(/[^a-z0-9._-]/g, '_') + '.bin');
    let buf: Buffer | null = null;
    if (fs.existsSync(f)) buf = fs.readFileSync(f);
    else if (coin.thumb) {
      const r = await fetch(coin.thumb, { signal: AbortSignal.timeout(8000) });
      if (r.ok) { buf = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(f, buf); }
    }
    if (buf) {
      const png = buf[0] === 0x89 && buf[1] === 0x50, jpg = buf[0] === 0xff && buf[1] === 0xd8, gif = buf[0] === 0x47;
      if (png || jpg || gif) uri = `data:image/${png ? 'png' : jpg ? 'jpeg' : 'gif'};base64,${buf.toString('base64')}`;
    }
  } catch { /* fall through to initials */ }
  logoMem.set(coin.id, uri);
  return uri;
}
const palette = ['#7C5CFF', '#22C55E', '#F59E0B', '#EC4899', '#06B6D4', '#EF4444'];
async function coinBadge(coin: { id: string; symbol: string; thumb: string | null }, cx: number, cy: number, r: number): Promise<string> {
  const uri = await logoDataUri(coin);
  const clip = `clip${Math.abs(cx * 31 + cy)}`;
  if (uri) return `<clipPath id="${clip}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="#fff" opacity=".9"/><image href="${uri}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#${clip})"/>`;
  const col = palette[[...coin.id].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/><text x="${cx}" y="${cy + r * 0.3}" text-anchor="middle" font-size="${r * 0.85}" font-weight="800" fill="#fff">${esc(coin.symbol.slice(0, 3))}</text>`;
}

const bg = (accent = '#7C5CFF') => `
<defs>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1020"/><stop offset=".6" stop-color="#171046"/><stop offset="1" stop-color="#2A1065"/></linearGradient>
  <radialGradient id="glow" cx=".85" cy=".1" r=".7"><stop offset="0" stop-color="${accent}" stop-opacity=".55"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#glow)"/>`;
const header = (sub: string) => `
<text x="72" y="118" font-size="40" font-weight="800" fill="#fff" letter-spacing="2">TREND<tspan fill="#A78BFA">&#160;DRAFT</tspan></text>
<text x="${W - 72}" y="118" text-anchor="end" font-size="30" font-weight="700" fill="#A5B4FC">${esc(sub)}</text>`;
const footer = (line: string) => `
<rect x="72" y="${H - 190}" width="${W - 144}" height="2" fill="#fff" opacity=".12"/>
<text x="72" y="${H - 130}" font-size="32" font-weight="700" fill="#fff">${esc(line)}</text>
<text x="72" y="${H - 78}" font-size="26" fill="#A5B4FC">Free to play · no money · picks committed on Solana</text>
<text x="72" y="${H - 38}" font-size="24" fill="#8B93B8">Data by CoinGecko</text>
<text x="${W - 72}" y="${H - 38}" text-anchor="end" font-size="26" font-weight="700" fill="#A78BFA">${esc(config.botUsername ? 't.me/' + config.botUsername : 'Telegram Mini App')}</text>`;

function render(svgInner: string): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Be Vietnam Pro">${svgInner}</svg>`;
  const r = new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Be Vietnam Pro' }, fitTo: { mode: 'width', value: W } });
  return Buffer.from(r.render().asPng());
}

export async function resultCard(userId: number, date: string): Promise<Buffer | null> {
  const u = R.getUser(userId);
  const sc: RoundScore | null = R.savedScore(userId, date);
  if (!u || !sc) return null;
  const season = R.userSeasonTotals(userId, date);
  const rows = await Promise.all(sc.picks.map(async (p, i) => {
    const coin = R.getCoin(p.coinId)!;
    const y = 420 + i * 190;
    const chip = p.hit ? `Trended · best rank #${p.bestRank}` : 'Did not trend';
    return `<rect x="72" y="${y}" width="${W - 144}" height="160" rx="32" fill="#fff" opacity="${p.hit ? '.10' : '.05'}"/>
      ${await coinBadge(coin, 164, y + 80, 52)}
      <text x="244" y="${y + 74}" font-size="42" font-weight="800" fill="#fff">${esc(coin.name.slice(0, 18))}</text>
      <text x="244" y="${y + 120}" font-size="28" fill="${p.hit ? '#4ADE80' : '#F87171'}" font-weight="700">${esc(chip)}${p.contrarian > 0 ? '  ·  rare pick +' + p.contrarian : ''}</text>
      <text x="${W - 110}" y="${y + 98}" text-anchor="end" font-size="52" font-weight="800" fill="${p.hit ? '#fff' : '#6B7280'}">+${p.points}</text>`;
  }));
  const extras = [sc.perfect ? `Perfect draft +${sc.perfect}` : '', sc.streakBonus ? `${sc.streak}-day streak +${sc.streakBonus}` : ''].filter(Boolean).join('   ·   ');
  const svg = `${bg(sc.hits ? '#22C55E' : '#7C5CFF')}${header(fmtDate(date))}
    <text x="72" y="230" font-size="38" font-weight="700" fill="#C4B5FD">${esc(u.first_name.slice(0, 22))}'s results</text>
    <text x="72" y="355" font-size="150" font-weight="800" fill="#fff">${sc.total}<tspan font-size="48" fill="#A5B4FC" dx="14">points</tspan></text>
    ${rows.join('')}
    <text x="72" y="1018" font-size="30" font-weight="700" fill="#FDE68A">${esc(extras || (sc.hits ? `${sc.hits} of ${sc.picks.length} trended` : 'Every coin was a miss. Tomorrow is a new draft.'))}</text>
    ${footer(season.rank ? `Season ${season.season.n}: #${season.rank} with ${season.total} pts` : `Season ${season.season.n}`)}`;
  return render(svg);
}

export async function draftCard(userId: number, date: string): Promise<Buffer | null> {
  const u = R.getUser(userId);
  const d = R.getDraft(userId, date);
  if (!u || !d) return null;
  // Before the cutoff the picks stay secret (otherwise friends could copy them and the contrarian bonus would be pointless).
  const reveal = now() >= cutoffMs(date);
  const rows = await Promise.all(d.coinIds.map(async (id, i) => {
    const coin = R.getCoin(id)!;
    const y = 360 + i * 210;
    const badge = reveal ? await coinBadge(coin, 170, y + 90, 58) : `<circle cx="170" cy="${y + 90}" r="58" fill="#7C5CFF" opacity=".55"/><text x="170" y="${y + 112}" text-anchor="middle" font-size="64" font-weight="800" fill="#fff">?</text>`;
    return `<rect x="72" y="${y}" width="${W - 144}" height="180" rx="36" fill="#fff" opacity=".10"/>
      ${badge}
      <text x="258" y="${y + 86}" font-size="48" font-weight="800" fill="#fff">${reveal ? esc(coin.name.slice(0, 17)) : 'Sealed pick #' + (i + 1)}</text>
      <text x="258" y="${y + 136}" font-size="30" fill="#A5B4FC">${reveal ? esc(coin.symbol) + (coin.mcap_rank ? '  ·  rank #' + coin.mcap_rank : '') : 'Revealed at 00:00 UTC'}</text>`;
  }));
  const svg = `${bg()}${header(fmtDate(date))}
    <text x="72" y="230" font-size="38" font-weight="700" fill="#C4B5FD">${esc(u.first_name.slice(0, 22))} ${reveal ? 'thinks these will trend' : 'sealed a draft'}</text>
    <text x="72" y="310" font-size="64" font-weight="800" fill="#fff">${reveal ? 'My draft for ' + esc(fmtDate(date)) : 'Which 3 coins will trend?'}</text>
    ${rows.join('')}
    <text x="72" y="1040" font-size="34" font-weight="700" fill="#FDE68A">Can you out-predict me? Draft yours.</text>
    ${footer(reveal ? 'Locked at 00:00 UTC · results next day' : 'Sealed on Solana at 00:00 UTC')}`;
  return render(svg);
}

export async function boardCard(date: string, scope: 'daily' | 'season'): Promise<Buffer> {
  const rows = scope === 'daily' ? R.dailyBoard(date, 5) : R.seasonBoard(date, 5);
  const season = R.seasonInfo(date);
  const items = rows.map((r, i) => {
    const y = 330 + i * 150;
    const medal = ['#FBBF24', '#CBD5E1', '#F59E0B'][i] ?? '#6366F1';
    return `<rect x="72" y="${y}" width="${W - 144}" height="124" rx="30" fill="#fff" opacity="${i === 0 ? '.14' : '.07'}"/>
      <circle cx="146" cy="${y + 62}" r="36" fill="${medal}"/><text x="146" y="${y + 76}" text-anchor="middle" font-size="40" font-weight="800" fill="#111827">${r.rank}</text>
      <text x="212" y="${y + 80}" font-size="44" font-weight="700" fill="#fff">${esc(r.name)}</text>
      <text x="${W - 110}" y="${y + 80}" text-anchor="end" font-size="46" font-weight="800" fill="#fff">${r.total}</text>`;
  });
  const svg = `${bg('#F59E0B')}${header(scope === 'daily' ? fmtDate(date) : `Season ${season.n}`)}
    <text x="72" y="230" font-size="64" font-weight="800" fill="#fff">${scope === 'daily' ? 'Daily leaderboard' : `Season ${season.n} leaderboard`}</text>
    <text x="72" y="285" font-size="30" fill="#A5B4FC">${scope === 'daily' ? 'Who read the crowd best yesterday?' : `${season.start} to ${season.end}`}</text>
    ${items.join('') || '<text x="72" y="420" font-size="40" fill="#A5B4FC">No scores yet. Be the first!</text>'}
    ${footer('Join the game in Telegram')}`;
  return render(svg);
}
