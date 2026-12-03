// Renders mobile screenshots of the Mini App against a simulated, time-travelled database (offline, no Telegram needed).
//   npm run build:web && npm run screenshots
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const root = path.resolve(import.meta.dirname, '..');
const SERVERLESS = process.env.SHOTS_BACKEND === 'serverless'; // default: the legacy Node server; serverless: tgcloud/ code on the local shim
const out = process.env.SHOTS_DIR ?? path.join(root, 'screenshots-build');
const DB = '/tmp/trenddraft-shots.sqlite';
const PORT = Number(process.env.SHOTS_PORT ?? 18431);
const chrome = process.env.CHROME_PATH ?? ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
if (!chrome) throw new Error('Set CHROME_PATH to a Chrome/Chromium binary');
fs.mkdirSync(out, { recursive: true });

console.log('seeding simulated 3-day history…');
const sim = SERVERLESS
  ? spawnSync('node', ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/simulate.mjs'], { cwd: root, env: { ...process.env, TG_LOCAL_DB: DB }, encoding: 'utf8' })
  : spawnSync('npx', ['tsx', 'scripts/simulate.ts'], { cwd: root, env: { ...process.env, SIM_DB: DB }, encoding: 'utf8' });
if (sim.status !== 0) { console.error(sim.stdout, sim.stderr); process.exit(1); }

if (await fetch(`http://localhost:${PORT}/healthz`).then(() => true, () => false)) throw new Error(`Port ${PORT} is already in use (set SHOTS_PORT)`);
const server = spawn(SERVERLESS ? 'node' : 'npx', SERVERLESS ? ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/server.mjs'] : ['tsx', 'server/index.ts'], {
  cwd: root, stdio: 'ignore', detached: true, // own process group, so the whole tree can be killed (npx/tsx spawn children)
  env: { ...process.env, PORT: String(PORT), DB_PATH: DB, TG_LOCAL_DB: DB, COINGECKO_OFFLINE: '1', DEV_AUTH: '1', SOLANA_DISABLED: '1', FAKE_NOW: '2026-12-07T13:00:00Z', BOT_TOKEN: '', PUBLIC_URL: '', BOT_USERNAME: 'TrendDraftBot', MINIAPP_SHORT_NAME: 'play' },
});
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/healthz')).ok) break; } catch { /* wait */ } await new Promise((r) => setTimeout(r, 500)); }

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); // Telegram dark; light shots use ?theme=light
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shot = async (name: string, full = false) => { await wait(900); await page.screenshot({ path: path.join(out, name + '.png'), fullPage: full }); console.log('saved', name); };
const clickText = async (sel: string, text: string) => {
  await page.evaluate((s, t) => { const el = [...document.querySelectorAll(s)].find((e) => e.textContent?.includes(t)) as HTMLElement | undefined; el?.click(); }, sel, text);
};

try {
  // 1) onboarding for a brand-new player
  await page.goto(`${base}/?dev=9001:Milad`, { waitUntil: 'networkidle2' });
  await shot('01-onboarding-1');
  await clickText('button', 'Next'); await clickText('button', 'Next');
  await shot('02-onboarding-3');
  await clickText('button', "Let's play");
  // 2) draft
  await wait(600);
  await shot('03-draft-empty');
  const coins = await page.$$('button.coin');
  for (const i of [0, 3, 6]) await coins[i]?.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('04-draft-picked');
  await page.click('.bar .btn'); await wait(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('05-draft-saved');
  await clickText('button.chip', 'Search');
  await page.type('input.search', 'sol'); await wait(1200);
  await shot('06-draft-search');
  // 3) an experienced player: live + result + proof
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&tab=live`, { waitUntil: 'networkidle2' });
  await clickText('button', 'Verify'); await wait(1000);
  await page.setViewport({ width: 390, height: 1700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await shot('07-live-result');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&tab=board`, { waitUntil: 'networkidle2' });
  await shot('08-board-daily');
  await clickText('button.chip', 'Season');
  await shot('09-board-season');
  await page.goto(`${base}/?dev=1001:Player1&skipob=1&tab=invite`, { waitUntil: 'networkidle2' });
  await shot('10-invite');
  // 4) Persian (RTL) UI
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&lang=fa`, { waitUntil: 'networkidle2' });
  await shot('11-draft-fa-rtl');
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&lang=hy&tab=live`, { waitUntil: 'networkidle2' });
  await shot('12-live-hy');
  // 5) Telegram light theme
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&theme=light`, { waitUntil: 'networkidle2' });
  await shot('13-draft-light');
  await page.setViewport({ width: 390, height: 1700, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&theme=light&tab=live`, { waitUntil: 'networkidle2' });
  await shot('14-live-light');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&theme=light&tab=board`, { waitUntil: 'networkidle2' });
  await shot('15-board-light');
  await page.goto(`${base}/?dev=1003:Player3&skipob=1&lang=fa&theme=light&tab=board`, { waitUntil: 'networkidle2' });
  await shot('16-board-fa-light');
  // 6) share cards
  for (const [name, url] of [['card-result', '/card/result/2026-12-06/1003.png'], ['card-draft', '/card/draft/2026-12-06/1003.png'], ['card-board', '/card/board/season/2026-12-06.png']]) {
    const r = await fetch(base + url); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(await r.arrayBuffer())); console.log('saved', name);
  }
} finally { await browser.close(); try { process.kill(-server.pid!, 'SIGTERM'); } catch { server.kill(); } }
