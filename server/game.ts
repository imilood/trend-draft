// Pure game rules: no I/O here so they are easy to test and to explain to judges.
export interface SnapshotCoin { coinId: string; rank: number }
export interface DaySnapshot { ts: number; coins: SnapshotCoin[] }

export interface CoinDayStat { appearances: number; bestRank: number | null; snapshots: number }

/** How did each coin do on a given UTC day, across that day's hourly CoinGecko trending snapshots? */
export function dayStats(snapshots: DaySnapshot[]): Map<string, CoinDayStat> {
  const out = new Map<string, CoinDayStat>();
  for (const s of snapshots) {
    for (const c of s.coins) {
      const cur = out.get(c.coinId) ?? { appearances: 0, bestRank: null, snapshots: snapshots.length };
      cur.appearances += 1;
      cur.bestRank = cur.bestRank === null ? c.rank : Math.min(cur.bestRank, c.rank);
      out.set(c.coinId, cur);
    }
  }
  return out;
}

export const HIT_POINTS = 100;
export const PERFECT_BONUS = 50;
export const STREAK_STEP = 10;
export const STREAK_CAP = 50;
export const CONTRARIAN_MAX = 0.5; // up to +50% on a hit that few players picked

export const rankBonus = (bestRank: number | null): number =>
  bestRank === null ? 0 : bestRank <= 3 ? 50 : bestRank <= 7 ? 30 : 10;

export interface PickScore {
  coinId: string;
  hit: boolean;
  bestRank: number | null;
  appearances: number;
  base: number;       // 100 when the coin trended at least once that day
  rankBonus: number;  // 50 / 30 / 10 for best rank 1-3 / 4-7 / 8+
  pickShare: number;  // fraction of this round's players who picked it
  contrarian: number; // extra points for rare hits
  points: number;
}

export interface RoundScore {
  picks: PickScore[];
  hits: number;
  perfect: number;
  streak: number;       // consecutive rounds with at least one hit, including this one
  streakBonus: number;
  total: number;
  contrarianActive: boolean;
}

export interface ScoreInput {
  coinIds: string[];
  stats: Map<string, CoinDayStat>;
  pickCounts: Map<string, number>; // coinId -> how many players picked it this round
  totalPlayers: number;
  minPlayersForContrarian: number;
  previousStreak: number;          // streak after the previous round (0 if they missed a day or had no hit)
}

export function scoreEntry(inp: ScoreInput): RoundScore {
  const contrarianActive = inp.totalPlayers >= inp.minPlayersForContrarian;
  const picks: PickScore[] = inp.coinIds.map((coinId) => {
    const st = inp.stats.get(coinId);
    const hit = !!st && st.appearances > 0;
    const base = hit ? HIT_POINTS : 0;
    const rb = hit ? rankBonus(st!.bestRank) : 0;
    const share = inp.totalPlayers > 0 ? (inp.pickCounts.get(coinId) ?? 1) / inp.totalPlayers : 1;
    const contrarian = hit && contrarianActive ? Math.round((base + rb) * CONTRARIAN_MAX * (1 - share)) : 0;
    return {
      coinId, hit, bestRank: st?.bestRank ?? null, appearances: st?.appearances ?? 0,
      base, rankBonus: rb, pickShare: share, contrarian, points: base + rb + contrarian,
    };
  });
  const hits = picks.filter((p) => p.hit).length;
  const perfect = hits === inp.coinIds.length && hits > 0 ? PERFECT_BONUS : 0;
  const streak = hits > 0 ? inp.previousStreak + 1 : 0;
  const streakBonus = hits > 0 ? Math.min(Math.max(streak - 1, 0) * STREAK_STEP, STREAK_CAP) : 0;
  const total = picks.reduce((a, p) => a + p.points, 0) + perfect + streakBonus;
  return { picks, hits, perfect, streak, streakBonus, total, contrarianActive };
}

/** Season index (1-based) for a UTC date, given the season start and length. */
export function seasonOf(date: string, seasonStart: string, seasonDays: number): { n: number; start: string; end: string } {
  const d = Date.parse(date + 'T00:00:00Z');
  const s = Date.parse(seasonStart + 'T00:00:00Z');
  const idx = Math.max(0, Math.floor((d - s) / 86_400_000 / seasonDays));
  const start = new Date(s + idx * seasonDays * 86_400_000).toISOString().slice(0, 10);
  const end = new Date(s + (idx * seasonDays + seasonDays - 1) * 86_400_000).toISOString().slice(0, 10);
  return { n: idx + 1, start, end };
}
