// Shareable PNG cards (SVG -> PNG with resvg). 1080x1350 portrait, looks good in Telegram chats and on X.
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { config } from './config.ts';
import * as R from './rounds.ts';
import { now, cutoffMs } from './clock.ts';
import type { RoundScore } from './game.ts';

const FONT_DIR = path.resolve(import.meta.dirname, '../assets/fonts');
// Inter (Latin), Vazirmatn (Persian). Both SIL OFL, see assets/fonts/README.md.
const fontFiles = ['Inter-Regular.ttf', 'Inter-Medium.ttf', 'InterDisplay-Medium.ttf', 'Vazirmatn-Medium.ttf', 'Vazirmatn-SemiBold.ttf'].map((f) => path.join(FONT_DIR, f)).filter((f) => fs.existsSync(f));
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

// Aave style tokens (design/DESIGN.md). Cards use the dual surface: lavender wash on top, Obsidian sheet below.
const C = { violet: '#998eff', violetInk: '#5a4bdb', obsidian: '#221d1d', inkwell: '#0f0f10', raised: '#2b2525', lavender: '#ece6ff', iron: '#636161', ash: '#bcbbbb', pewter: '#8f8e8e',
  hit: '#86c9ad', miss: '#d08f94', gold: '#dcc17f', streak: '#e0a584' };
const F = { r: 'Inter, Vazirmatn', m: 'Inter Medium, Vazirmatn', d: 'Inter Display, Vazirmatn' };
const T = (x: number, y: number, size: number, fill: string, txt: string, o: { f?: keyof typeof F; a?: 'start' | 'middle' | 'end'; ls?: number } = {}) =>
  `<text x="${x}" y="${y}" font-family="${F[o.f ?? 'm']}" font-size="${size}" fill="${fill}" text-anchor="${o.a ?? 'start'}"${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${txt}</text>`;
/** Outlined or tinted pill with an estimated width (resvg has no text measuring). Returns svg and width. */
function pill(x: number, y: number, txt: string, o: { fg: string; fill?: string; stroke?: string; size?: number; a?: 'start' | 'end' }): { svg: string; w: number } {
  const size = o.size ?? 28, h = size + 28, w = Math.round(txt.length * size * 0.56 + 44);
  const px = o.a === 'end' ? x - w : x;
  return { w, svg: `<rect x="${px}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${o.fill ?? 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="2"` : ''}/>${T(px + w / 2, y + size + 6, size, o.fg, txt, { a: 'middle' })}` };
}
async function coinBadge(coin: { id: string; symbol: string; thumb: string | null }, cx: number, cy: number, r: number): Promise<string> {
  const uri = await logoDataUri(coin);
  const clip = `clip${Math.abs(cx * 31 + cy)}`;
  if (uri) return `<clipPath id="${clip}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r + 3}" fill="#fff" opacity=".95"/><image href="${uri}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#${clip})"/>`;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.violet}" fill-opacity=".2"/>${T(cx, cy + r * 0.3, r * 0.72, C.violet, esc(coin.symbol.slice(0, 3)), { a: 'middle' })}`;
}


/** Dual surface: lavender wash (white -> #ece6ff) on top, hard edge into a rounded Obsidian sheet. */
const shell = (sheetY: number, sub: string) => `
<defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${C.lavender}"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="${C.obsidian}"/>
<rect width="${W}" height="${sheetY + 80}" fill="url(#wash)"/>
<rect x="0" y="${sheetY}" width="${W}" height="${H - sheetY + 120}" rx="56" fill="${C.obsidian}"/>
<text x="72" y="116" font-family="${F.m}" font-size="42" fill="${C.obsidian}" letter-spacing="-1">Trend<tspan fill="${C.violetInk}">&#160;Draft</tspan></text>
${pill(W - 72, 70, sub, { fg: C.obsidian, stroke: C.violet, size: 26, a: 'end' }).svg}`;

const footer = (cta: string) => `
<rect x="72" y="${H - 236}" width="456" height="92" rx="46" fill="${C.violet}"/>
${T(300, H - 236 + 59, 32, C.inkwell, esc(cta), { a: 'middle' })}
${T(W - 72, H - 236 + 59, 30, C.ash, esc(config.botUsername ? 't.me/' + config.botUsername : 'Telegram Mini App'), { a: 'end', f: 'r' })}
${T(72, H - 92, 26, C.ash, 'Free to play · no money · picks committed on Solana', { f: 'r' })}
${T(72, H - 52, 24, C.pewter, 'Data by CoinGecko', { f: 'r' })}`;

function render(svgInner: string): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${F.r}">${svgInner}</svg>`;
  const r = new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } });
  return Buffer.from(r.render().asPng());
}

export async function resultCard(userId: number, date: string): Promise<Buffer | null> {
  const u = R.getUser(userId);
  const sc: RoundScore | null = R.savedScore(userId, date);
  if (!u || !sc) return null;
  const season = R.userSeasonTotals(userId, date);
  const rows = await Promise.all(sc.picks.map(async (p, i) => {
    const coin = R.getCoin(p.coinId)!;
    const y = 604 + i * 168;
    const chip = p.hit ? `Trended · best rank #${p.bestRank}` : 'Did not trend';
    return `<rect x="72" y="${y}" width="${W - 144}" height="146" rx="44" fill="${C.inkwell}"/>
      ${await coinBadge(coin, 164, y + 73, 46)}
      ${T(238, y + 66, 40, '#ffffff', esc(coin.name.slice(0, 18)))}
      ${T(238, y + 110, 28, p.hit ? C.hit : C.miss, esc(chip) + (p.contrarian > 0 ? esc(`  ·  rare pick +${p.contrarian}`) : ''), { f: 'r' })}
      ${T(W - 112, y + 88, 48, p.hit ? '#ffffff' : C.pewter, `+${p.points}`, { a: 'end', f: 'd', ls: -1.5 })}`;
  }));
  const pills: string[] = [];
  let px = 72;
  const add = (txt: string, o: Parameters<typeof pill>[3]) => { const p = pill(px, 440, txt, { size: 26, ...o }); pills.push(p.svg); px += p.w + 14; };
  add(sc.hits ? `${sc.hits} of ${sc.picks.length} trended` : 'No hits today', { fg: sc.hits ? '#1f6b50' : '#8e3a44', fill: sc.hits ? 'rgba(134,201,173,.30)' : 'rgba(208,143,148,.28)' });
  if (sc.streak > 1) add(`${sc.streak}-day streak${sc.streakBonus ? ' +' + sc.streakBonus : ''}`, { fg: '#8c4520', fill: 'rgba(224,165,132,.35)' });
  if (sc.perfect) add(`Perfect draft +${sc.perfect}`, { fg: C.violetInk, fill: 'rgba(153,142,255,.22)' });
  if (px < 640) add(season.rank ? `Season ${season.season.n} · #${season.rank}` : `Season ${season.season.n}`, { fg: C.obsidian, stroke: C.violet });
  const svg = `${shell(540, fmtDate(date))}
    ${T(72, 210, 32, C.iron, esc(u.first_name.slice(0, 22)), { f: 'r' })}
    <text x="72" y="392" font-family="${F.d}" font-size="200" fill="${C.obsidian}" letter-spacing="-10">${sc.total}<tspan font-family="${F.r}" font-size="44" fill="${C.iron}" letter-spacing="0" dx="28">points</tspan></text>
    ${pills.join('')}
    ${rows.join('')}
    ${footer('Play on Telegram')}`;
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
    const y = 548 + i * 178;
    const badge = reveal ? await coinBadge(coin, 170, y + 80, 54) : `<circle cx="170" cy="${y + 80}" r="54" fill="${C.violet}" fill-opacity=".2"/>${T(170, y + 102, 60, C.violet, '?', { a: 'middle' })}`;
    return `<rect x="72" y="${y}" width="${W - 144}" height="160" rx="44" fill="${C.inkwell}"/>
      ${badge}
      ${T(260, y + 76, 44, '#ffffff', reveal ? esc(coin.name.slice(0, 17)) : 'Sealed pick #' + (i + 1))}
      ${T(260, y + 122, 28, C.ash, reveal ? esc(coin.symbol) + (coin.mcap_rank ? '  ·  rank #' + coin.mcap_rank : '') : 'Revealed at 00:00 UTC', { f: 'r' })}`;
  }));
  const [l1, l2] = reveal ? ['My draft for', esc(fmtDate(date))] : ['Which 3 coins', 'will trend?'];
  const svg = `${shell(488, fmtDate(date))}
    ${T(72, 210, 32, C.iron, esc(u.first_name.slice(0, 22)) + (reveal ? ' thinks these will trend' : ' sealed a draft'), { f: 'r' })}
    ${T(72, 316, 96, C.obsidian, l1, { f: 'd', ls: -4.5 })}
    ${T(72, 412, 96, C.obsidian, l2, { f: 'd', ls: -4.5 })}
    ${rows.join('')}
    ${footer('Draft yours on Telegram')}`;
  return render(svg);
}

export async function boardCard(date: string, scope: 'daily' | 'season'): Promise<Buffer> {
  const rows = scope === 'daily' ? R.dailyBoard(date, 5) : R.seasonBoard(date, 5);
  const season = R.seasonInfo(date);
  const medal = [C.gold, C.ash, C.pewter];
  const items = rows.map((r, i) => {
    const y = 470 + i * 124;
    return `<rect x="72" y="${y}" width="${W - 144}" height="108" rx="44" fill="${i === 0 ? C.raised : C.inkwell}"/>
      <rect x="112" y="${y + 24}" width="60" height="60" rx="20" fill="${medal[i] ?? C.raised}"/>
      ${T(142, y + 66, 32, medal[i] ? C.inkwell : C.ash, String(r.rank), { a: 'middle' })}
      ${T(204, y + 68, 38, '#ffffff', esc(r.name.slice(0, 20)))}
      ${T(W - 112, y + 70, 44, '#ffffff', String(r.total), { a: 'end', f: 'd', ls: -1.5 })}`;
  });
  const svg = `${shell(408, scope === 'daily' ? fmtDate(date) : `Season ${season.n}`)}
    ${T(72, 260, 84, C.obsidian, scope === 'daily' ? 'Daily leaderboard' : `Season ${season.n} leaderboard`, { f: 'd', ls: -4 })}
    ${T(72, 330, 30, C.iron, scope === 'daily' ? 'Who read the crowd best yesterday?' : `${season.start} to ${season.end}`, { f: 'r' })}
    ${items.join('') || T(72, 540, 38, C.ash, 'No scores yet. Be the first!', { f: 'r' })}
    ${footer('Join the game')}`;
  return render(svg);
}
