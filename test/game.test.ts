import { describe, it, expect } from 'vitest';
import { dayStats, scoreEntry, seasonOf, rankBonus } from '../server/game';
import { buildTree, proofFor, verifyProof, leafFor } from '../server/merkle';
import { addDays, openRoundDate, utcDate } from '../server/clock';

const snaps = [
  { ts: 1, coins: [{ coinId: 'a', rank: 1 }, { coinId: 'b', rank: 9 }] },
  { ts: 2, coins: [{ coinId: 'a', rank: 3 }, { coinId: 'c', rank: 5 }] },
];

describe('day stats + scoring', () => {
  const stats = dayStats(snaps);
  it('tracks best rank and appearances', () => {
    expect(stats.get('a')).toMatchObject({ appearances: 2, bestRank: 1 });
    expect(stats.get('b')).toMatchObject({ appearances: 1, bestRank: 9 });
  });
  it('rank bonus tiers', () => { expect([rankBonus(1), rankBonus(3), rankBonus(4), rankBonus(7), rankBonus(8), rankBonus(15)]).toEqual([50, 50, 30, 30, 10, 10]); });
  it('scores hits, perfect and streak', () => {
    const r = scoreEntry({ coinIds: ['a', 'b', 'c'], stats, pickCounts: new Map(), totalPlayers: 1, minPlayersForContrarian: 5, previousStreak: 2 });
    // a: 100+50, b: 100+10, c: 100+30 = 390, perfect +50, streak 3 -> +20
    expect(r.hits).toBe(3);
    expect(r.perfect).toBe(50);
    expect(r.streak).toBe(3);
    expect(r.streakBonus).toBe(20);
    expect(r.total).toBe(390 + 50 + 20);
    expect(r.contrarianActive).toBe(false);
  });
  it('misses score zero and reset the streak', () => {
    const r = scoreEntry({ coinIds: ['x', 'y', 'z'], stats, pickCounts: new Map(), totalPlayers: 1, minPlayersForContrarian: 5, previousStreak: 4 });
    expect(r.total).toBe(0); expect(r.streak).toBe(0);
  });
  it('contrarian bonus rewards rare hits only when enough players', () => {
    const counts = new Map([['a', 9], ['c', 1]]);
    const r = scoreEntry({ coinIds: ['a', 'c', 'x'], stats, pickCounts: counts, totalPlayers: 10, minPlayersForContrarian: 5, previousStreak: 0 });
    const a = r.picks[0], c = r.picks[1];
    expect(a.contrarian).toBe(Math.round(150 * 0.5 * (1 - 0.9)));
    expect(c.contrarian).toBe(Math.round(130 * 0.5 * (1 - 0.1)));
    expect(c.contrarian).toBeGreaterThan(a.contrarian);
  });
});

describe('merkle commitment', () => {
  it('proves membership for every leaf, for odd and even counts', () => {
    for (const n of [1, 2, 3, 5, 8, 13]) {
      const leaves = Array.from({ length: n }, (_, i) => leafFor('2026-12-05', i + 1, ['a', 'b', 'c'], 'n' + i));
      const t = buildTree(leaves);
      for (const l of leaves) expect(verifyProof(l, proofFor(t, l)!, t.root)).toBe(true);
      expect(verifyProof(leafFor('2026-12-05', 999, ['a'], 'zz'), [], t.root)).toBe(n === 1 ? false : false);
    }
  });
  it('leaf does not depend on pick order but does on nonce', () => {
    expect(leafFor('d', 1, ['a', 'b', 'c'], 'n')).toBe(leafFor('d', 1, ['c', 'a', 'b'], 'n'));
    expect(leafFor('d', 1, ['a', 'b', 'c'], 'n')).not.toBe(leafFor('d', 1, ['a', 'b', 'c'], 'm'));
  });
});

describe('dates and seasons', () => {
  it('open round is tomorrow (UTC)', () => { expect(openRoundDate(Date.parse('2026-12-04T23:59:00Z'))).toBe('2026-12-05'); expect(openRoundDate(Date.parse('2026-12-05T00:00:00Z'))).toBe('2026-12-06'); });
  it('addDays crosses months', () => { expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); expect(utcDate(Date.parse('2026-12-04T10:00:00Z'))).toBe('2026-12-04'); });
  it('season windows', () => {
    expect(seasonOf('2026-12-04', '2026-12-04', 7)).toEqual({ n: 1, start: '2026-12-04', end: '2026-12-10' });
    expect(seasonOf('2026-12-11', '2026-12-04', 7)).toEqual({ n: 2, start: '2026-12-11', end: '2026-12-17' });
  });
});
