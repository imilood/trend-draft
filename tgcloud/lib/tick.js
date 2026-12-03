// All time-based work in one idempotent tick(). There is no cron in Telegram Serverless, so tick() is called
//   1. lazily, at the start of every Mini App call and every bot update (cheap: a kv lookup unless 20s have passed), and
//   2. every hour by a GitHub Actions schedule through `tgcloud run endpoints/ciTick` (see docs/SERVERLESS.md),
// so the hourly CoinGecko snapshot, the 00:00 UTC lock, the daily scoring and the notifications happen even on a quiet night.
import { REMINDER_HOUR_UTC } from './config.js';
import { run, kvGet, kvSet, all } from './db.js';
import { now, utcDate, openRoundDate, cutoffMs } from './clock.js';
import { CONTESTS, openKey, liveKey } from './contests.js';
import * as S from './store.js';
import { queueResults, queueReminders, drainOutbox } from './notify.js';

const LOCK_MS = 90_000;

async function step(did, name, fn) {
  try { const r = await fn(); if (r !== false) did.push(name); }
  catch (e) { console.warn(`[tick] ${name} failed:`, String(e?.message ?? e).slice(0, 160)); did.push(`${name}!failed`); }
}

export async function tick({ force = false, maxSend = 15 } = {}) {
  const t = now();
  const last = await kvGet('tick_at');
  if (!force && last && t - Number(last) < 20_000 && t >= Number(last)) return [];
  // cross-invocation lock: only one tick runs at a time
  await run`INSERT OR IGNORE INTO kv(k,v) VALUES('tick_lock','0')`;
  const got = await run`UPDATE kv SET v=${String(t + LOCK_MS)} WHERE k='tick_lock' AND CAST(v AS INTEGER) < ${t}`;
  if (got.rowsAffected !== 1) return [];
  const did = [];
  try {
    // 1. hourly trending snapshot (the scoring source and the public dataset); retry at most once a minute when CoinGecko fails
    const slot = Math.floor(t / 3_600_000);
    if ((await kvGet('snapshot_slot')) !== String(slot) && t - Number((await kvGet('snapshot_try')) ?? 0) > 60_000) {
      await kvSet('snapshot_try', t);
      await step(did, 'snapshot', async () => { await S.takeSnapshot(); await kvSet('snapshot_slot', slot); });
    }
    // 2. daily universe refresh (prices for the "Top coins" tab)
    if ((await kvGet('universe_day')) !== utcDate(t) && t - Number((await kvGet('universe_try')) ?? 0) > 5 * 60_000) {
      await kvSet('universe_try', t);
      await step(did, 'universe', async () => { await S.refreshUniverse(); await kvSet('universe_day', utcDate(t)); });
    }
    // 3. make sure the open and live rounds exist; lock everything past its cutoff
    for (const c of CONTESTS) { await S.ensureRound(openKey(c.id, t)); await S.ensureRound(liveKey(c.id, t)); }
    for (const r of await all`SELECT date FROM rounds WHERE status='open' ORDER BY date`) {
      if (t >= cutoffMs(r.date)) await step(did, 'lock ' + r.date, () => S.lockRound(r.date));
    }
    // 4. score finished days and queue the result messages
    for (const r of await all`SELECT date FROM rounds WHERE status='locked' ORDER BY date`) {
      await step(did, 'score ' + r.date, async () => {
        const res = await S.scoreRound(r.date);
        if (!res) return false;
        await queueResults(r.date, res);
      });
    }
    // 5. one gentle reminder per day
    if (REMINDER_HOUR_UTC >= 0 && new Date(t).getUTCHours() >= REMINDER_HOUR_UTC && (await kvGet('reminder_day')) !== utcDate(t)) {
      await kvSet('reminder_day', utcDate(t));
      await step(did, 'reminders', () => queueReminders(openRoundDate(t)));
    }
    // 6. send a few queued messages
    if (maxSend > 0) await step(did, 'outbox', async () => (await drainOutbox(maxSend)) > 0);
  } finally {
    await run`UPDATE kv SET v='0' WHERE k='tick_lock'`;
    await kvSet('tick_at', now());
  }
  return did;
}
