// Concurrent contests on the Serverless code: 1h, 4h, daily and weekly rounds side by side, driven by time travel.
import { boot } from './load.mjs';
const origLog = console.log;
console.log = (...a) => { if (!(typeof a[0] === 'string' && a[0].startsWith('TDJSON:'))) origLog(...a); };
const tg = await boot({ dbFile: ':memory:' });
const ADMIN = { id: 0, first_name: 'ci' };
globalThis.__tdApi = async () => ({ ok: true });
const t0 = Date.parse('2026-12-06T20:20:00Z'); // Sunday evening: the weekly round for the coming Monday is open
globalThis.__tdNow = t0;
const U = (i) => ({ id: 2000 + i, first_name: `P${i}` });
const out = {};
const me0 = await tg.endpoint('me', {}, U(1));
out.keys = Object.fromEntries(me0.contests.map((c) => [c.id, { open: c.open.date, live: c.live.date, msLeft: c.open.msLeft }]));
const coins = (await tg.endpoint('coins', { tab: 'top' }, U(1))).coins.map((c) => c.id);
out.badContest = await tg.endpoint('saveDraft', { coinIds: coins.slice(0, 3), contest: 'nope' }, U(1)).then(() => 'accepted', (e) => e.parameters?.code);
let step = 0;
for (let m = 0; m <= 9 * 24 * 60; m += 30) {
  globalThis.__tdNow = t0 + m * 60_000;
  // everyone (re)drafts in every contest every 30 minutes, always into that contest's open round
  {
    for (let i = 1; i <= 4; i++) for (const c of ['1h', '4h', '1d', '7d']) {
      const pick = [0, 1, 2].map((k) => coins[(i * 3 + k + step) % 40]);
      try { await tg.endpoint('saveDraft', { coinIds: pick, contest: c }, U(i)); } catch { /* closed */ }
    }
    step++;
  }
  await tg.endpoint('ciTick', {}, ADMIN);
}
globalThis.__tdNow = t0 + 9 * 86_400_000 + 3_600_000;
await tg.endpoint('ciTick', {}, ADMIN);
const lib = await tg.lib('store');
const { all } = await tg.lib('db');
const rows = await all`SELECT date, status, n_players FROM rounds`;
const scored = (p) => rows.filter((r) => r.status === 'scored' && r.n_players > 0 && (p === '1d' ? /^\d{4}-/.test(r.date) : r.date.startsWith(p + ':'))).length;
out.scoredRounds = { '1h': scored('1h'), '4h': scored('4h'), '1d': scored('1d'), '7d': scored('7d') };
out.boards = {};
for (const c of ['1h', '4h', '7d']) { const b = await tg.endpoint('leaderboard', { contest: c }, U(1)); out.boards[c] = { scope: b.scope, rows: b.rows.length, top: b.rows[0]?.total > 0 }; }
const me = await tg.endpoint('me', {}, U(1));
out.after = Object.fromEntries(me.contests.map((c) => [c.id, { last: !!c.last, lastDate: c.lastDate }]));
const hourly = rows.filter((r) => r.date.startsWith('1h:') && r.status === 'scored' && r.n_players > 0)[0];
out.proof = hourly ? (await tg.endpoint('myProof', { date: hourly.date }, U(1)).then((p) => p.valid, () => 'err')) : 'none';
console.log('CONTESTJSON:' + JSON.stringify(out));
