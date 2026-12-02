// A single idempotent tick() does all time-based work, so a restart or a missed minute can never skip a step.
import { config } from './config.ts';
import { db, kvGet, kvSet } from './db.ts';
import { now, utcDate, openRoundDate, liveRoundDate, addDays } from './clock.ts';
import * as R from './rounds.ts';

export interface Hooks {
  onScored?: (date: string) => Promise<void>;
  onReminder?: (date: string) => Promise<void>;
}
export const hooks: Hooks = {};

let busy = false;
export async function tick(): Promise<string[]> {
  if (busy) return [];
  busy = true;
  const did: string[] = [];
  try {
    const t = now();
    const d = new Date(t);

    // 1. hourly trending snapshot (the scoring source and the public dataset)
    const slot = Math.floor(t / 3_600_000);
    if (d.getUTCMinutes() >= config.snapshotMinute && kvGet('snapshot_slot') !== String(slot)) {
      try { await R.takeSnapshot(); kvSet('snapshot_slot', String(slot)); did.push('snapshot'); }
      catch (e) { console.warn('[snapshot] failed:', (e as Error).message); if (!kvGet('snap_fail_' + slot)) kvSet('snap_fail_' + slot, '1'); }
    }
    // 2. daily universe refresh (prices for the "Top coins" tab)
    if (kvGet('universe_day') !== utcDate(t)) {
      try { await R.refreshUniverse(); kvSet('universe_day', utcDate(t)); did.push('universe'); } catch (e) { console.warn('[universe] failed:', (e as Error).message); }
    }

    // 3. make sure the open and live rounds exist; lock everything past its cutoff
    R.ensureRound(openRoundDate(t));
    R.ensureRound(liveRoundDate(t));
    for (const r of db.prepare("SELECT date FROM rounds WHERE status='open' ORDER BY date").all() as { date: string }[]) {
      if (r.date <= liveRoundDate(t)) { await R.lockRound(r.date); did.push('lock ' + r.date); }
    }
    // 4. retry Solana memos that failed (RPC down, committer unfunded...)
    await R.retryPendingCommits();

    // 5. score finished days, then tell players
    for (const r of db.prepare("SELECT date FROM rounds WHERE status='locked' ORDER BY date").all() as { date: string }[]) {
      const res = await R.scoreRound(r.date);
      if (res) { did.push('score ' + r.date); try { await hooks.onScored?.(r.date); } catch (e) { console.warn('[onScored]', (e as Error).message); } }
    }

    // 6. one gentle reminder per day
    if (config.reminderHourUtc >= 0 && d.getUTCHours() >= config.reminderHourUtc && kvGet('reminder_day') !== utcDate(t)) {
      kvSet('reminder_day', utcDate(t));
      try { await hooks.onReminder?.(openRoundDate(t)); did.push('reminder'); } catch (e) { console.warn('[onReminder]', (e as Error).message); }
    }
  } finally { busy = false; }
  return did;
}

export function startScheduler(everyMs = 30_000) {
  void tick().then((d) => d.length && console.log('[tick]', d.join(', ')));
  return setInterval(() => { void tick().then((d) => d.length && console.log('[tick]', d.join(', '))).catch((e) => console.error('[tick] error', e)); }, everyMs);
}
export const _addDays = addDays;
