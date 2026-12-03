// Concurrent contests: the same game on several timeframes. A round is identified by a "round key":
//   daily  -> 'YYYY-MM-DD' (unchanged, so existing data keeps working)
//   others -> '<contest>:YYYY-MM-DDTHH:mm' (UTC start of the window the picks are about)
// Picks for a round lock at its window start; the round is scored from the CoinGecko snapshots taken inside [start, end).
import { now } from './clock.js';

export const CONTESTS = [
  { id: '1h', label: 'Hourly', ms: 3_600_000, board: 24 * 3_600_000 },
  { id: '4h', label: '4 hours', ms: 4 * 3_600_000, board: 24 * 3_600_000 },
  { id: '1d', label: 'Daily', ms: 86_400_000, board: 0 }, // daily keeps its season board
  { id: '7d', label: 'Weekly', ms: 7 * 86_400_000, board: 28 * 86_400_000 },
];
export const KEY_RE = /^(\d{4}-\d{2}-\d{2}|(1h|4h|7d):\d{4}-\d{2}-\d{2}T\d{2}:\d{2})$/;
const WEEK_ANCHOR = Date.parse('2026-11-30T00:00:00Z'); // a Monday
export const contestById = (id) => CONTESTS.find((c) => c.id === id);
export const isContestId = (id) => !!contestById(id);

export const windowStart = (c, t = now()) => (c.id === '7d' ? WEEK_ANCHOR + Math.floor((t - WEEK_ANCHOR) / c.ms) * c.ms : Math.floor(t / c.ms) * c.ms);
export const keyOf = (c, startMs) => (c.id === '1d' ? new Date(startMs).toISOString().slice(0, 10) : `${c.id}:${new Date(startMs).toISOString().slice(0, 16)}`);
export const openKey = (id, t = now()) => { const c = contestById(id); return keyOf(c, windowStart(c, t) + c.ms); };
export const liveKey = (id, t = now()) => { const c = contestById(id); return keyOf(c, windowStart(c, t)); };

export function parseKey(key) {
  const m = /^(1h|4h|7d):(.+)$/.exec(key);
  const c = contestById(m ? m[1] : '1d');
  const startMs = Date.parse(m ? m[2] + ':00Z' : key + 'T00:00:00Z');
  return { contest: c, startMs, endMs: startMs + c.ms };
}
export const roundEnd = (key) => parseKey(key).endMs;
export const prevKey = (key) => { const p = parseKey(key); return keyOf(p.contest, p.startMs - p.contest.ms); };
export const contestOfKey = (key) => parseKey(key).contest;
