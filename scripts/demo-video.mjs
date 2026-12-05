// Records the demo video: headless Chrome drives the Mini App (390x844) inside a 1920x1080 canvas with captions.
// Needs the local server with simulated data (see README "Demo video"). Usage: node scripts/demo-video.mjs [out.mp4]
// Env: BASE (default http://localhost:18555), EXPLORER_URL (a real Solana Explorer link to show in the proof scene).
import puppeteer from 'puppeteer-core';
const BASE = process.env.BASE ?? 'http://localhost:18555';
const OUT = process.argv[2] ?? '/workspace/trend-draft-demo.mp4';
const WALLET = 'CrW19DFX7vgUoDJSAEAuH78UULRp8rSf3ZseUbLyz9Nk';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await b.newPage();
await page.setViewport({ width: 1920, height: 1080 });
await page.goto(BASE + '/?dev=9000:Shell&skipob');
await page.evaluate(() => {
  document.documentElement.innerHTML = `<head><style>
  *{box-sizing:border-box} body{margin:0;width:1920px;height:1080px;background:#0f0f10;color:#fff;font-family:Inter,'Noto Sans',system-ui,sans-serif;overflow:hidden;position:relative}
  .glow{position:absolute;inset:0;background:radial-gradient(900px 600px at 78% 40%,rgba(153,142,255,.22),transparent),radial-gradient(700px 500px at 10% 100%,rgba(153,142,255,.10),transparent)}
  .brand{position:absolute;left:90px;top:64px;font-size:30px;font-weight:600;letter-spacing:-.02em} .brand b{color:#998eff;font-weight:600}
  #cap{position:absolute;left:90px;top:300px;width:820px}
  #step{font-size:22px;letter-spacing:.14em;text-transform:uppercase;color:#998eff;font-weight:600}
  #ttl{font-size:76px;line-height:1.04;font-weight:600;letter-spacing:-.035em;margin:18px 0 26px}
  #txt{font-size:32px;line-height:1.4;color:#b9b8bd}
  #note{position:absolute;left:90px;bottom:56px;font-size:20px;color:#7c7b82}
  #phone{position:absolute;left:1120px;top:84px;width:430px;height:912px;border-radius:64px;background:#1b1b1d;padding:34px 20px;box-shadow:0 0 0 2px #333,0 40px 120px rgba(0,0,0,.6)}
  #phone iframe{width:390px;height:844px;border:0;border-radius:36px;background:#0f0f10;display:block}
  #card{position:absolute;inset:0;background:#0f0f10;display:none;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 220px;z-index:9}
  #card .glow{opacity:1} #card h1{font-size:110px;margin:0;letter-spacing:-.04em;line-height:1.02;font-weight:600;position:relative} #card h1 b{color:#998eff;font-weight:600}
  #card p{font-size:38px;line-height:1.4;color:#b9b8bd;margin:34px 0 0;position:relative;max-width:1300px} #card small{position:relative;margin-top:40px;font-size:26px;color:#998eff}
  #card img{position:relative;max-height:560px;border-radius:18px;margin-top:30px;box-shadow:0 0 0 1px #333}
  </style></head><body><div class="glow"></div><div class="brand">Trend <b>Draft</b></div>
  <div id="cap"><div id="step"></div><div id="ttl"></div><div id="txt"></div></div>
  <div id="note">Demo uses simulated local data (12 simulated players). Coins and trending ranks come from the bundled CoinGecko fixtures.</div>
  <div id="phone"><iframe id="app"></iframe></div>
  <div id="card"><div class="glow"></div><h1 id="ch"></h1><p id="cp"></p><small id="cs"></small><img id="ci" style="display:none"></div></body>`;
});
const card = async (h, p, s = '', secs = 6, img) => { await page.evaluate((h, p, s, img) => { document.getElementById('ch').innerHTML = h; document.getElementById('cp').innerHTML = p; document.getElementById('cs').textContent = s; const i = document.getElementById('ci'); if (img) { i.src = img; i.style.display = 'block'; } else i.style.display = 'none'; document.getElementById('card').style.display = 'flex'; }, h, p, s, img ?? ''); await sleep(secs * 1000); await page.evaluate(() => (document.getElementById('card').style.display = 'none')); };
const cap = (step, ttl, txt) => page.evaluate((a, b2, c) => { document.getElementById('step').textContent = a; document.getElementById('ttl').textContent = b2; document.getElementById('txt').textContent = c; }, step, ttl, txt);
const load = async (user) => { await page.evaluate((u) => { document.getElementById('app').src = u; }, `${BASE}/?dev=${user}&theme=dark`); await sleep(2500); };
const inApp = (fn, ...args) => page.evaluate((src, args) => { const d = document.getElementById('app').contentWindow; return d.eval(`(${src})(...${JSON.stringify(args)})`); }, fn.toString(), args);
const clickText = (sel, text) => inApp((sel, text) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(text)); if (e) e.click(); return !!e; }, sel, text);
const scrollApp = (y) => inApp((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);

// Fetch the explorer screenshot before recording so the proof scene is in the video.
let explorerShot;
if (process.env.EXPLORER_URL) {
  const p2 = await b.newPage();
  await p2.setViewport({ width: 1600, height: 900 });
  await p2.goto(process.env.EXPLORER_URL, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
  await sleep(4000);
  await p2.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /accept|opt-out/i.test(x.textContent || '')); b && b.click(); });
  await sleep(500);
  await p2.screenshot({ path: '/tmp/explorer.png' });
  await p2.close();
  explorerShot = 'data:image/png;base64,' + (await import('node:fs')).readFileSync('/tmp/explorer.png').toString('base64');
}

const rec = await page.screencast({ path: OUT, speed: 1 });
await card('Can you guess what will <b>trend</b>?', 'Trend Draft turns CoinGecko\'s trending list into a free daily game you play inside Telegram.', 'Superteam × CoinGecko · Long Tail · Consumer Apps', 7);
await card('The problem', 'Newcomers face thousands of coins and no safe way to learn how the market moves. Trend Draft is a 10-second habit: pick 3 coins, wait, learn why you scored.', '', 8);

await cap('Step 0 · First open', 'A 4-step intro', 'No wallet, no money. The app explains the game before you play.');
await load('9001:You');
for (let i = 0; i < 3; i++) { await sleep(4500); await clickText('button', 'Next'); }
await sleep(4500);
await clickText('button', "Let's play"); await sleep(1500);

await cap('Step 1 · Home', 'Pick → Lock → Results', 'Every contest shows where you are, when picks lock and when results arrive.');
await sleep(7000);
await cap('Step 2 · Pick', 'Choose 3 coins', 'CoinGecko\'s trending coins, big movers and top coins, with logos, price and market-cap rank.');
await scrollApp(560); await sleep(2500);
for (let i = 0; i < 3; i++) { await inApp((i) => { document.querySelectorAll('.coin')[i]?.click(); }, i); await sleep(2200); }
await scrollApp(0); await sleep(2500);
await scrollApp(560); await sleep(1000);
await clickText('button', 'Lock in my picks'); await sleep(2500);
await scrollApp(0);
await cap('Step 3 · Locked', 'Your picks are locked', 'The round locks at its cutoff and a fingerprint of all picks goes to Solana, so nobody can change them later.');
await sleep(7000);

await cap('Contests', 'Four timeframes', 'Hourly, 4-hour, daily and weekly. Each has its own countdown, rounds and leaderboard.');
for (const n of ['Hourly', '4 hours', 'Weekly', 'Daily']) { await clickText('.contest', n); await sleep(3500); }

await load('1001:Player1');
await cap('Results', 'See why you scored', 'Each coin shows the points: trended +100, rank bonus, rare-pick bonus, streaks.');
await clickText('.nav button', 'Results'); await sleep(3500);
await scrollApp(330); await sleep(5500);
await scrollApp(900); await sleep(4500);
await scrollApp(0);
await cap('Leaderboard', 'Climb the board', 'Top players per contest, plus a season ranking.');
await clickText('.nav button', 'Leaders'); await sleep(7000);
await cap('Invite', 'One tap to invite', 'Opens Telegram\'s share sheet with a ready card. Each friend who plays gives you +30 points.');
await clickText('.nav button', 'Invite'); await sleep(8000);

await card('Provable on <b>Solana</b>', 'Each round\'s picks become a Merkle root, posted with the Memo program. Players verify their own picks in the app; anyone can recompute the root.', explorerShot ? 'Real devnet transaction — explorer.solana.com' : `Committer wallet on devnet: ${WALLET.slice(0, 8)}…${WALLET.slice(-6)}`, explorerShot ? 10 : 12, explorerShot);
await card('Try it now', 't.me/TrendDraftBot  ·  play.funway.site', 'Free · no wallet needed · open source', 6);
await rec.stop();
await b.close();
console.log('saved', OUT);
