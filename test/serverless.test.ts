// Tests for the Telegram Serverless build (tgcloud/): pure modules directly, the whole loop through the local shim in a child process.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { sha256hex } from '../tgcloud/lib/sha256.js';
import * as M from '../tgcloud/lib/merkle.js';
import * as legacy from '../server/merkle';
import { scoreEntry, dayStats } from '../tgcloud/lib/game.js';
import * as legacyGame from '../server/game';

const root = path.resolve(import.meta.dirname, '..');

describe('sha256 (pure JS, runs inside the isolate)', () => {
  it('matches node:crypto for ascii, unicode and block-boundary lengths', () => {
    const inputs = ['', 'abc', 'td1|2026-12-05|42|bitcoin,ethereum,solana|deadbeef', 'сыр 🧀 日本語 \u{1F680}', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(65), 'y'.repeat(1000)];
    for (const s of inputs) expect(sha256hex(s)).toBe(createHash('sha256').update(s).digest('hex'));
  });
});

describe('Serverless modules are byte-compatible with the Node build', () => {
  it('same leaves, roots and proofs', () => {
    const leaves = Array.from({ length: 7 }, (_, i) => M.leafFor('2026-12-05', 100 + i, ['c', 'a', 'b'], 'n' + i));
    expect(leaves).toEqual(Array.from({ length: 7 }, (_, i) => legacy.leafFor('2026-12-05', 100 + i, ['c', 'a', 'b'], 'n' + i)));
    const t = M.buildTree(leaves), lt = legacy.buildTree(leaves);
    expect(t.root).toBe(lt.root);
    for (const l of leaves) expect(M.verifyProof(l, M.proofFor(t, l)!, t.root)).toBe(true);
    expect(M.memoForRound('2026-12-05', 7, t.root)).toBe(legacy.memoForRound('2026-12-05', 7, t.root));
  });
  it('same scoring', () => {
    const snaps = [{ ts: 1, coins: [{ coinId: 'a', rank: 1 }, { coinId: 'b', rank: 9 }] }, { ts: 2, coins: [{ coinId: 'a', rank: 3 }, { coinId: 'c', rank: 5 }] }];
    const inp = (stats: unknown) => ({ coinIds: ['a', 'b', 'x'], stats, pickCounts: new Map([['a', 7], ['b', 1]]), totalPlayers: 8, minPlayersForContrarian: 5, previousStreak: 2 });
    expect(scoreEntry(inp(dayStats(snaps)) as never)).toEqual(legacyGame.scoreEntry(inp(legacyGame.dayStats(snaps)) as never));
  });
});

describe('whole game loop on the Serverless code (local shim, offline CoinGecko)', () => {
  const r = spawnSync('node', ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/simulate.mjs'], { cwd: root, env: { ...process.env, SIM_JSON: '1' }, encoding: 'utf8' });
  const out = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()!) : null;
  it('runs without errors', () => { expect(r.stderr).toBe(''); expect(r.status).toBe(0); });
  it('takes an hourly snapshot all day long, 24 per day', () => { for (const d of out.snapshotsPerDay.slice(0, 3)) expect(d.n).toBe(24); });
  it('locks, scores and commits both rounds, and every proof verifies', () => {
    for (const d of ['2026-12-05', '2026-12-06']) {
      expect(out.rounds[d]).toMatchObject({ status: 'scored', entries: 12, players: 12, proofValid: true });
      expect(out.rounds[d].memoSig).toMatch(/^SIM/);
    }
  });
  it('pays the referral bonus up to the cap and queues the result messages', () => {
    expect(out.referral).toEqual({ invited: 10, seasonBonus: 300 });
    expect(out.messagesSent).toBeGreaterThanOrEqual(24);
  });
});

describe('bot handlers on the Serverless code', () => {
  const r = spawnSync('node', ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/bot-smoke.mjs'], { cwd: root, encoding: 'utf8' });
  const out = r.status === 0 ? JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('BOTJSON:'))!.slice(8)) : null;
  it('runs without errors', () => { expect(r.stderr).toBe(''); expect(r.status).toBe(0); });
  it('/start welcomes, records the referral and offers the game', () => {
    expect(out.start[0].params.text).toContain('Welcome to Trend Draft, Ann');
    expect(out.start[0].params.reply_markup.inline_keyboard[0][0].text).toBe("Play today's draft");
    expect(out.refBy).toBe(5);
  });
  it('/today reflects the saved draft, /help lists the commands, plain text is ignored', () => {
    expect(out.todayEmpty[0].params.text).toContain('No picks yet');
    expect(out.today[0].params.text).toContain('Bitcoin (BTC), Ethereum (ETH), Solana (SOL)');
    expect(out.help[0].params.text).toContain('/play /today /results /board /invite');
    expect(out.ignored).toEqual([]);
  });
  it('blocking the bot mutes the player', () => { expect(out.mutedAfterBlock).toBe(1); });
});

describe('concurrent contests (1h, 4h, daily, weekly)', () => {
  const r = spawnSync('node', ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/contests-smoke.mjs'], { cwd: root, encoding: 'utf8', timeout: 120_000 });
  const out = r.status === 0 ? JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('CONTESTJSON:'))!.slice(12)) : null;
  it('runs without errors', () => { expect(r.stderr).toBe(''); expect(r.status).toBe(0); });
  it('each contest has its own open round and its own countdown', () => {
    expect(out.keys['1h'].open).toBe('1h:2026-12-06T21:00');
    expect(out.keys['4h'].open).toBe('4h:2026-12-07T00:00');
    expect(out.keys['1d'].open).toBe('2026-12-07');
    expect(out.keys['7d'].open).toBe('7d:2026-12-07T00:00');
    expect(out.keys['1h'].msLeft).toBe(40 * 60_000);
    expect(out.keys['1h'].msLeft).toBeLessThan(out.keys['4h'].msLeft);
  });
  it('rejects an unknown contest', () => { expect(out.badContest).toBe('bad_contest'); });
  it('locks and scores rounds of every contest type, with their own boards', () => {
    for (const c of ['1h', '4h', '1d', '7d']) expect(out.scoredRounds[c]).toBeGreaterThan(0);
    expect(out.scoredRounds['1h']).toBeGreaterThan(out.scoredRounds['4h']);
    for (const c of ['1h', '4h', '7d']) expect(out.boards[c]).toMatchObject({ scope: 'contest', top: true });
    for (const c of Object.values(out.after) as { last: boolean }[]) expect(c.last).toBe(true);
  });
  it('merkle proofs verify for short-contest rounds too', () => { expect(out.proof).toBe(true); });
});

describe('channel gate and one-tap invite', () => {
  const r = spawnSync('node', ['--import', './scripts/tgcloud-local/register.mjs', 'scripts/tgcloud-local/bot-smoke.mjs'], { cwd: root, encoding: 'utf8' });
  const out = JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('BOTJSON:'))!.slice(8));
  it('non-members get a join prompt with Join / I joined buttons, and the referral is still recorded', () => {
    const m = out.gateStart[0].params;
    expect(m.text).toContain('join our channel @trenddraft');
    expect(m.reply_markup.inline_keyboard[0][0].url).toBe('https://t.me/trenddraft');
    expect(m.reply_markup.inline_keyboard[1][0].callback_data).toBe('gate_check');
    expect(out.gateRef).toBe(5);
  });
  it('the Mini App API returns only the gate for non-members and blocks drafting with not_member', () => {
    expect(out.gateMe.gate.member).toBe(false);
    expect(out.gateMe.open).toBeUndefined();
    expect(out.gateSave).toBe('not_member');
    expect(out.gateStillOut.member).toBe(false);
  });
  it('"I joined" rechecks, unlocks and welcomes', () => {
    expect(out.gateCb).toEqual(['answerCallbackQuery', 'sendMessage']);
    expect(out.gateIn.member).toBe(true);
    expect(out.gateMeIn.member).toBe(true);
    expect(out.gateSaveIn).toBe(true);
  });
  it('prepares a share message with the referral link and answers inline queries', () => {
    expect(out.share.id).toBe('PM1');
    expect(out.shareCall.url).toContain('?start=ref_');
    expect(out.inline).toEqual(['photo', 'article']);
  });
  it('the invite stats count invitees and the points they earned', () => { expect(out.refStats).toMatchObject({ invited: 2, earned: 60 }); });
});
