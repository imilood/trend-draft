// End-to-end simulation of the whole loop on the Serverless code (offline, local shim, no Telegram, no Solana funds):
//   hourly lazy ticks -> drafts through the endpoints -> lock + merkle root -> CI memo hand-off -> scoring -> leaderboards
// Run:  npm run simulate:serverless      (TG_LOCAL_DB=/path/file.sqlite keeps the database; SIM_JSON=1 prints a JSON summary)
import fs from 'node:fs';
import { boot } from './load.mjs';

// endpoints print TDJSON lines for the CI script; hide them here
const origLog = console.log;
console.log = (...a) => { if (!(typeof a[0] === 'string' && a[0].startsWith('TDJSON:'))) origLog(...a); };

const dbFile = process.env.TG_LOCAL_DB || ':memory:';
if (dbFile !== ':memory:') for (const f of [dbFile, dbFile + '-wal', dbFile + '-shm']) if (fs.existsSync(f)) fs.rmSync(f);
const tg = await boot({ dbFile });
const ADMIN = { id: 0, first_name: 'ci' };
const log = (...a) => { if (!process.env.SIM_JSON) console.log(...a); };

const start = Date.parse('2026-12-04T00:03:00Z');
globalThis.__tdNow = start;
let sent = 0;
globalThis.__tdApi = async (method) => { if (method === 'sendMessage') sent++; return { ok: true }; };

let seed = 7;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const PLAYERS = 12;
const user = (i) => ({ id: 1000 + i, first_name: `Player${i}`, username: `p${i}` });

// player 1 registers first so the others can be invited by them
const me1 = await tg.endpoint('me', {}, user(1));
for (let i = 2; i <= PLAYERS; i++) await tg.endpoint('me', {}, user(i), { start_param: `ref_${me1.user.refCode}` });
const coinsList = (await tg.endpoint('coins', { tab: 'top' }, user(1))).coins.map((c) => c.id);

let pendingSeen = 0;
for (let day = 0; day < 3; day++) {
  for (let h = 0; h < 24; h++) {
    globalThis.__tdNow = start + day * 86_400_000 + h * 3_600_000;
    if (h === 12) {
      for (let i = 1; i <= PLAYERS; i++) {
        const pool = rnd() < 0.5 ? coinsList.slice(0, 12) : coinsList.slice(0, 60);
        const picks = new Set();
        while (picks.size < 3) picks.add(pool[Math.floor(rnd() * pool.length)]);
        await tg.endpoint('saveDraft', { coinIds: [...picks] }, user(i));
      }
    }
    // the hourly CI call: runs tick and hands back the Solana memos still to post
    const r = await tg.endpoint('ciTick', {}, ADMIN);
    for (const m of r.pending) {
      pendingSeen++;
      await tg.endpoint('ciCommitted', { items: [{ kind: m.kind, date: m.date, signature: `SIM${String(pendingSeen).padStart(4, '0')}`, cluster: 'simulated' }] }, ADMIN);
    }
  }
}
globalThis.__tdNow = start + 3 * 86_400_000 + 600_000;
const last = await tg.endpoint('ciTick', {}, ADMIN);
log('final tick:', last.did.join(' | '));

const out = { rounds: {}, messagesSent: sent };
for (const date of ['2026-12-05', '2026-12-06']) {
  const res = await tg.endpoint('results', { date }, user(3));
  const proof = await tg.endpoint('myProof', { date }, user(3));
  out.rounds[date] = { status: res.round.status, entries: res.round.nEntries, root: res.round.commit?.root, memoSig: res.round.commit?.signature, players: res.players, proofValid: proof.valid, proofLen: proof.proof.length, top: res.board.slice(0, 3).map((b) => `${b.rank}.${b.name} ${b.total}pts/${b.hits}hits`) };
  log(`\nRound ${date}: status=${res.round.status} entries=${res.round.nEntries} root=${res.round.commit?.root.slice(0, 16)}… sig=${res.round.commit?.signature} resultsSig=${res.round.results?.signature}`);
  log(`  proof for Player3 valid: ${proof.valid} (siblings: ${proof.proof.length})`);
  log('  daily top 3:', out.rounds[date].top.join(' | '));
}
const season = await tg.endpoint('leaderboard', { scope: 'season' }, user(3));
out.season = season.rows.slice(0, 5).map((b) => `${b.rank}.${b.name} ${b.total}`);
const me = await tg.endpoint('me', {}, user(1));
out.referral = { invited: me.referral.invited, seasonBonus: me.season.bonus };
out.stats = me.stats;
out.snapshotsPerDay = (await (await tg.lib('db')).all`SELECT day, COUNT(*) n FROM snapshots GROUP BY day ORDER BY day`);
log('\nSeason board top 5:', out.season.join(' | '));
log('Referral for Player1:', JSON.stringify(out.referral), '| stats:', JSON.stringify(out.stats), '| messages queued->sent:', sent);
if (process.env.SIM_JSON) console.log(JSON.stringify(out));
