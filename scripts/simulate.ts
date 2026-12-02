// End-to-end simulation of the whole loop with fake players and fixture data (no network, no Telegram, no Solana funds):
//   snapshots -> drafts -> lock + merkle root + (simulated) memo -> scoring -> leaderboards
// Run:  npm run simulate
process.env.COINGECKO_OFFLINE = '1';
process.env.DB_PATH = process.env.SIM_DB ?? '/tmp/trenddraft-sim.sqlite';
import fs from 'node:fs';
for (const f of [process.env.DB_PATH!, process.env.DB_PATH + '-wal', process.env.DB_PATH + '-shm']) if (fs.existsSync(f)) fs.rmSync(f);

const { setFixedNow } = await import('../server/clock.ts');
const R = await import('../server/rounds.ts');
const { tick } = await import('../server/scheduler.ts');
const { fixtureCoins } = await import('../server/coingecko.ts');
const { verifyProof } = await import('../server/merkle.ts');
const { saveCoins } = await import('../server/coingecko.ts');

const log = (...a: unknown[]) => console.log(...a);
let n = 0;
R.setMemoSender(async (text) => ({ signature: `SIM${String(++n).padStart(4, '0')}${Buffer.from(text).toString('hex').slice(0, 24)}`, cluster: 'simulated' }));

saveCoins(fixtureCoins());
const coins = fixtureCoins().slice(0, 60).map((c) => c.id);
const PLAYERS = 12;
for (let i = 1; i <= PLAYERS; i++) R.upsertUser({ id: 1000 + i, first_name: `Player${i}`, username: `p${i}` }, i > 1 ? R.getUser(1001)!.ref_code : null);

const start = Date.parse('2026-12-04T00:03:00Z');
let seed = 7;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

for (let day = 0; day < 3; day++) {
  // Players draft during the day for tomorrow
  for (let h = 0; h < 24; h++) {
    setFixedNow(start + day * 86_400_000 + h * 3_600_000);
    if (h === 12) {
      for (let i = 1; i <= PLAYERS; i++) {
        const pool = rnd() < 0.5 ? coins.slice(0, 12) : coins.slice(0, 60); // herd vs contrarian
        const picks = new Set<string>();
        while (picks.size < 3) picks.add(pool[Math.floor(rnd() * pool.length)]);
        await R.saveDraft(1000 + i, [...picks]);
      }
    }
    await tick();
  }
}
setFixedNow(start + 3 * 86_400_000 + 600_000);
const did = await tick();
log('final tick:', did.join(' | '));

for (const date of ['2026-12-05', '2026-12-06']) {
  const r = R.getRound(date)!;
  log(`\nRound ${date}: status=${r.status} entries=${r.n_entries} root=${r.merkle_root?.slice(0, 16)}… memo=${r.commit_memo?.slice(0, 40)}… sig=${r.commit_sig?.slice(0, 14)}…`);
  const p = R.proofFor_(date, 1003)!;
  log(`  proof for Player3 verifies against root: ${verifyProof(p.leaf, p.proof, r.merkle_root!)} (siblings: ${p.proof.length})`);
  log('  daily top 3:', R.dailyBoard(date, 3).map((b) => `${b.rank}.${b.name} ${b.total}pts/${b.hits}hits`).join(' | '));
}
log('\nSeason board top 5:', R.seasonBoard('2026-12-06', 5).map((b) => `${b.rank}.${b.name} ${b.total}`).join(' | '));
log('Stats:', JSON.stringify(R.stats()));
log('Referral stats for Player1:', JSON.stringify(R.referralStats(1001)), 'bonus season:', JSON.stringify(R.userSeasonTotals(1001, '2026-12-06')));
