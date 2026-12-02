// Single source of "now" so tests and the simulator can time-travel.
let offsetMs = Number(process.env.FAKE_CLOCK_OFFSET_MS ?? 0);
let fixed: number | null = process.env.FAKE_NOW ? Date.parse(process.env.FAKE_NOW) : null;

export const now = (): number => (fixed ?? Date.now() + offsetMs);
export const setFixedNow = (ms: number | null) => { fixed = ms; };
export const advance = (ms: number) => { fixed = (fixed ?? Date.now() + offsetMs) + ms; };

const DAY = 86_400_000;
export const utcDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const dayStartMs = (date: string): number => Date.parse(date + 'T00:00:00Z');
export const addDays = (date: string, n: number): string => utcDate(dayStartMs(date) + n * DAY);
/** The round players can still draft for (tomorrow, UTC). */
export const openRoundDate = (ms = now()): string => addDays(utcDate(ms), 1);
/** The round being observed right now (today, UTC). */
export const liveRoundDate = (ms = now()): string => utcDate(ms);
/** Picks for round T lock at T 00:00 UTC. */
export const cutoffMs = (roundDate: string): number => dayStartMs(roundDate);
export const DAY_MS = DAY;
