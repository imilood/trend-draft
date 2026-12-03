// Single source of "now" so tests can time-travel (globalThis.__tdNow is never set in production).
export const now = () => (globalThis.__tdNow ?? Date.now());
export const DAY_MS = 86_400_000;
export const utcDate = (ms) => new Date(ms).toISOString().slice(0, 10);
export const dayStartMs = (date) => Date.parse(date + 'T00:00:00Z');
export const addDays = (date, n) => utcDate(dayStartMs(date) + n * DAY_MS);
/** The round players can still draft for (tomorrow, UTC). */
export const openRoundDate = (ms = now()) => addDays(utcDate(ms), 1);
/** The round being observed right now (today, UTC). */
export const liveRoundDate = (ms = now()) => utcDate(ms);
/** Picks for round T lock at T 00:00 UTC. */
export const cutoffMs = (key) => (/^\d{4}-\d{2}-\d{2}$/.test(key) ? dayStartMs(key) : Date.parse(key.slice(key.indexOf(':') + 1) + ':00Z'));
