// Hourly job for the Telegram Serverless deployment (run by .github/workflows/tick.yml, or by hand).
//   1. `tgcloud run endpoints/ciTick`  -> forces the tick (snapshot, lock, score, outbox) and returns the Solana memos still to post
//   2. posts each memo with @solana/web3.js (the isolate has no ed25519 signer, so signing happens here)
//   3. `tgcloud run endpoints/ciCommitted` -> tells the app the signatures
//   4. exports yesterday's snapshots to dataset/trending/<date>.json (public dataset, Data by CoinGecko)
// Needs TGCLOUD_TOKEN (CLI access token from @BotFather -> Serverless -> CLI Access) and, for step 2, SOLANA_SECRET_KEY (+ SOLANA_CLUSTER).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ADMIN_CTX = '{ initData: { user: { id: 0 } } }'; // user id 0 is only reachable with the CLI token: endpoints/ci*.js check it
const root = path.resolve(import.meta.dirname, '..');

function tgRun(endpoint: string, input: unknown): { json: Record<string, unknown> | null; out: string } {
  const r = spawnSync('npx', ['tgcloud', 'run', `endpoints/${endpoint}`, JSON.stringify(input), '--ctx', ADMIN_CTX], { cwd: root, encoding: 'utf8', env: process.env });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  if (r.status !== 0) { console.error(`tgcloud run ${endpoint} failed (${r.status}):`, out.split('\n').slice(-8).join('\n')); process.exit(1); }
  const line = out.split('\n').reverse().find((l) => l.includes('TDJSON:'));
  return { json: line ? (JSON.parse(line.slice(line.indexOf('TDJSON:') + 7)) as Record<string, unknown>) : null, out };
}

const tick = tgRun('ciTick', {});
if (!tick.json) { console.error('ciTick returned no TDJSON line. Raw output:\n' + tick.out.slice(-1500)); process.exit(1); }
console.log('tick:', (tick.json.did as string[]).join(', ') || 'nothing to do', '| stats', JSON.stringify(tick.json.stats));

const pending = tick.json.pending as { kind: 'round' | 'results'; date: string; memo: string }[];
if (pending.length) {
  if (!process.env.SOLANA_SECRET_KEY && !process.env.SOLANA_KEYPAIR_PATH) console.warn(`${pending.length} memo(s) pending but no SOLANA_SECRET_KEY: skipping (the game still works, proofs say "posting to Solana").`);
  else {
    const sol = await import('../server/solana.ts');
    const items: Record<string, string>[] = [];
    for (const m of pending) {
      try {
        const res = await sol.postMemo(m.memo);
        console.log(`memo ${m.kind} ${m.date} -> ${res.cluster} ${res.signature.slice(0, 16)}…`);
        items.push({ kind: m.kind, date: m.date, signature: res.signature, cluster: res.cluster });
      } catch (e) {
        const msg = (e as Error).message.split('\n')[0].slice(0, 160);
        console.warn(`memo ${m.kind} ${m.date} failed: ${msg}`);
        if (m.kind === 'round') items.push({ kind: m.kind, date: m.date, error: msg });
      }
    }
    if (items.length) console.log('reported:', JSON.stringify(tgRun('ciCommitted', { items }).json ?? 'ok'));
  }
}

// Public dataset: yesterday's snapshots, once.
const y = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const file = path.join(root, 'dataset/trending', `${y}.json`);
if (!fs.existsSync(file)) {
  const ex = tgRun('ciExport', { date: y }).json;
  if (ex && (ex.snapshots as unknown[]).length) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(ex)); console.log('dataset written:', path.relative(root, file)); }
}
