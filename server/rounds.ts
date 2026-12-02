// Round lifecycle: snapshot -> draft -> lock (+ merkle root, Solana memo) -> score -> leaderboards.
import { randomBytes } from 'node:crypto';
import { config } from './config.ts';
import { db, tx } from './db.ts';
import { now, utcDate, openRoundDate, liveRoundDate, cutoffMs, addDays, DAY_MS, dayStartMs } from './clock.ts';
import { fetchTrending, fetchMarkets, saveCoins } from './coingecko.ts';
import { buildTree, leafFor, proofFor, memoForRound, memoForResults, sha256hex } from './merkle.ts';
import { dayStats, scoreEntry, seasonOf, type RoundScore, type DaySnapshot } from './game.ts';
import * as sol from './solana.ts';

export interface UserRow { id: number; username: string | null; first_name: string; lang: string | null; ref_by: number | null; ref_code: string; muted: number; onboarded: number; created_at: number; last_seen: number; last_reminder_date: string | null }
export interface CoinRow { id: string; symbol: string; name: string; thumb: string | null; mcap_rank: number | null; price: number | null; change24h: number | null }
export interface RoundRow { date: string; status: 'open' | 'locked' | 'scored'; locked_at: number | null; n_entries: number | null; merkle_root: string | null; commit_memo: string | null; commit_sig: string | null; commit_cluster: string | null; commit_error: string | null; scored_at: number | null; results_hash: string | null; results_sig: string | null; n_players: number | null }

const q = <T>(sql: string, ...p: (string | number | null)[]) => db.prepare(sql).all(...p) as T[];
const one = <T>(sql: string, ...p: (string | number | null)[]) => db.prepare(sql).get(...p) as T | undefined;
const run = (sql: string, ...p: (string | number | null)[]) => db.prepare(sql).run(...p);

// ---------------------------------------------------------------- memo sender (swappable for simulation)
type MemoSender = (text: string) => Promise<{ signature: string; cluster: string }>;
let memoSender: MemoSender = (t) => sol.postMemo(t);
export const setMemoSender = (f: MemoSender) => { memoSender = f; };

// ---------------------------------------------------------------- users
const newRefCode = () => randomBytes(4).toString('hex');
export function upsertUser(u: { id: number; username?: string | null; first_name?: string | null; language_code?: string | null }, refCode?: string | null): UserRow {
  const t = now();
  const existing = one<UserRow>('SELECT * FROM users WHERE id=?', u.id);
  if (existing) {
    run('UPDATE users SET username=?, first_name=?, lang=COALESCE(?,lang), last_seen=? WHERE id=?', u.username ?? null, (u.first_name ?? existing.first_name).slice(0, 40), u.language_code ?? null, t, u.id);
    return one<UserRow>('SELECT * FROM users WHERE id=?', u.id)!;
  }
  let refBy: number | null = null;
  if (refCode) { const r = one<{ id: number }>('SELECT id FROM users WHERE ref_code=?', refCode.replace(/^ref_/, '')); if (r && r.id !== u.id) refBy = r.id; }
  run('INSERT INTO users(id,username,first_name,lang,ref_by,ref_code,created_at,last_seen) VALUES(?,?,?,?,?,?,?,?)', u.id, u.username ?? null, (u.first_name ?? 'Player').slice(0, 40), u.language_code ?? null, refBy, newRefCode(), t, t);
  return one<UserRow>('SELECT * FROM users WHERE id=?', u.id)!;
}
export const getUser = (id: number) => one<UserRow>('SELECT * FROM users WHERE id=?', id);
export const setOnboarded = (id: number) => run('UPDATE users SET onboarded=1 WHERE id=?', id);
export const setMuted = (id: number, m: boolean) => run('UPDATE users SET muted=? WHERE id=?', m ? 1 : 0, id);

// ---------------------------------------------------------------- coins + snapshots
export const getCoin = (id: string) => one<CoinRow>('SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE id=?', id);
export function coinsByIds(ids: string[]): CoinRow[] {
  return ids.map((i) => getCoin(i)).filter(Boolean) as CoinRow[];
}

export async function takeSnapshot(): Promise<number> {
  const { coins, source } = await fetchTrending();
  const t = now();
  return tx(() => {
    const r = run('INSERT INTO snapshots(ts,day,source,n_coins) VALUES(?,?,?,?)', t, utcDate(t), source, coins.length);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO snapshot_coins(snapshot_id,rank,coin_id,symbol,name,mcap_rank,price,change24h) VALUES(?,?,?,?,?,?,?,?)');
    for (const c of coins) ins.run(id, c.rank, c.id, c.symbol, c.name, c.mcapRank, c.price, c.change24h);
    saveCoins(coins);
    return id;
  });
}
export const lastSnapshot = () => one<{ id: number; ts: number; day: string; source: string }>('SELECT * FROM snapshots ORDER BY ts DESC LIMIT 1');
export function trendingNow(): (CoinRow & { rank: number })[] {
  const s = lastSnapshot();
  if (!s) return [];
  return q<CoinRow & { rank: number }>(`SELECT sc.rank, sc.coin_id AS id, COALESCE(c.symbol,sc.symbol) AS symbol, COALESCE(c.name,sc.name) AS name, c.thumb, sc.mcap_rank, sc.price, sc.change24h
    FROM snapshot_coins sc LEFT JOIN coins c ON c.id=sc.coin_id WHERE sc.snapshot_id=? ORDER BY sc.rank`, s.id);
}
export function daySnapshots(date: string): DaySnapshot[] {
  const snaps = q<{ id: number; ts: number }>('SELECT id, ts FROM snapshots WHERE day=? ORDER BY ts', date);
  return snaps.map((s) => ({ ts: s.ts, coins: q<{ coinId: string; rank: number }>('SELECT coin_id AS coinId, rank FROM snapshot_coins WHERE snapshot_id=?', s.id) }));
}
export async function refreshUniverse(): Promise<number> {
  const coins = await fetchMarkets({ perPage: 250 });
  saveCoins(coins);
  return coins.length;
}
/** Make sure we know a coin (so a pick can be stored and shown). */
export async function resolveCoin(id: string): Promise<CoinRow | undefined> {
  const have = getCoin(id);
  if (have) return have;
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/.test(id)) return undefined;
  try { const r = await fetchMarkets({ ids: [id] }); if (r.length) { saveCoins(r); return getCoin(id); } } catch { /* ignore */ }
  return undefined;
}

// ---------------------------------------------------------------- rounds + drafts
export function ensureRound(date: string): RoundRow {
  run("INSERT OR IGNORE INTO rounds(date,status) VALUES(?, 'open')", date);
  return one<RoundRow>('SELECT * FROM rounds WHERE date=?', date)!;
}
export const getRound = (date: string) => one<RoundRow>('SELECT * FROM rounds WHERE date=?', date);

export interface Draft { date: string; coinIds: string[]; nonce: string; leaf: string | null; updatedAt: number }
export function getDraft(userId: number, date: string): Draft | null {
  const e = one<{ nonce: string; leaf: string | null; updated_at: number }>('SELECT nonce, leaf, updated_at FROM entries WHERE round_date=? AND user_id=?', date, userId);
  if (!e) return null;
  const coinIds = q<{ coin_id: string }>('SELECT coin_id FROM picks WHERE round_date=? AND user_id=? ORDER BY slot', date, userId).map((r) => r.coin_id);
  return { date, coinIds, nonce: e.nonce, leaf: e.leaf, updatedAt: e.updated_at };
}

export class GameError extends Error { constructor(public code: string, msg: string, public status = 400) { super(msg); } }

export async function saveDraft(userId: number, coinIds: string[]): Promise<Draft> {
  const date = openRoundDate();
  if (now() >= cutoffMs(date)) throw new GameError('closed', 'This round is locked');
  const ids = [...new Set(coinIds.map((s) => String(s).trim()).filter(Boolean))];
  if (ids.length !== config.draftSize || ids.length !== coinIds.length) throw new GameError('bad_picks', `Pick exactly ${config.draftSize} different coins`);
  for (const id of ids) if (!(await resolveCoin(id))) throw new GameError('unknown_coin', `Unknown coin: ${id.slice(0, 40)}`);
  const t = now();
  ensureRound(date);
  const first = !one('SELECT 1 FROM entries WHERE user_id=?', userId);
  tx(() => {
    const ex = one<{ nonce: string }>('SELECT nonce FROM entries WHERE round_date=? AND user_id=?', date, userId);
    if (ex) run('UPDATE entries SET updated_at=?, leaf=NULL WHERE round_date=? AND user_id=?', t, date, userId);
    else run('INSERT INTO entries(round_date,user_id,nonce,created_at,updated_at) VALUES(?,?,?,?,?)', date, userId, randomBytes(12).toString('hex'), t, t);
    run('DELETE FROM picks WHERE round_date=? AND user_id=?', date, userId);
    ids.forEach((id, i) => run('INSERT INTO picks(round_date,user_id,slot,coin_id) VALUES(?,?,?,?)', date, userId, i, id));
  });
  if (first) grantReferral(userId, date);
  return getDraft(userId, date)!;
}

/** Referral loop: the inviter earns +30 season points when the invitee drafts for the first time (max 10 per season). */
export const REFERRAL_POINTS = 30;
export const REFERRAL_CAP = 10;
function grantReferral(inviteeId: number, date: string) {
  const u = getUser(inviteeId);
  if (!u?.ref_by) return;
  const s = seasonOf(date, config.seasonStart, config.seasonDays);
  const n = one<{ c: number }>("SELECT COUNT(*) c FROM bonuses WHERE user_id=? AND reason='referral' AND date BETWEEN ? AND ?", u.ref_by, s.start, s.end)!.c;
  if (n >= REFERRAL_CAP) return;
  run("INSERT OR IGNORE INTO bonuses(user_id,date,points,reason,ref_user) VALUES(?,?,?,?,?)", u.ref_by, date, REFERRAL_POINTS, 'referral', inviteeId);
}

// ---------------------------------------------------------------- lock + commitment
export async function lockRound(date: string): Promise<RoundRow> {
  const r = ensureRound(date);
  if (r.status !== 'open') return r;
  if (now() < cutoffMs(date)) throw new GameError('too_early', 'Cutoff not reached');
  const entries = q<{ user_id: number; nonce: string }>('SELECT user_id, nonce FROM entries WHERE round_date=?', date);
  const leaves: string[] = [];
  tx(() => {
    for (const e of entries) {
      const coins = q<{ coin_id: string }>('SELECT coin_id FROM picks WHERE round_date=? AND user_id=? ORDER BY slot', date, e.user_id).map((x) => x.coin_id);
      if (coins.length !== config.draftSize) continue;
      const leaf = leafFor(date, e.user_id, coins, e.nonce);
      run('UPDATE entries SET leaf=? WHERE round_date=? AND user_id=?', leaf, date, e.user_id);
      leaves.push(leaf);
    }
    const tree = buildTree(leaves);
    const memo = leaves.length ? memoForRound(date, leaves.length, tree.root) : null;
    run("UPDATE rounds SET status='locked', locked_at=?, n_entries=?, merkle_root=?, commit_memo=? WHERE date=?", now(), leaves.length, leaves.length ? tree.root : null, memo, date);
  });
  await commitRound(date);
  return getRound(date)!;
}

/** Post (or retry) the Solana memo for a locked round. Failure is not fatal: the game continues and we retry later. */
export async function commitRound(date: string): Promise<void> {
  const r = getRound(date);
  if (!r || !r.commit_memo || r.commit_sig) return;
  try {
    const res = await memoSender(r.commit_memo);
    run('UPDATE rounds SET commit_sig=?, commit_cluster=?, commit_error=NULL WHERE date=?', res.signature, res.cluster, date);
    console.log(`[commit] ${date} root ${r.merkle_root!.slice(0, 12)}… -> ${res.cluster} ${res.signature.slice(0, 12)}…`);
  } catch (e) {
    const msg = (e as Error).message.split('\n')[0].slice(0, 200);
    run('UPDATE rounds SET commit_error=? WHERE date=?', msg, date);
    console.warn(`[commit] ${date} failed, will retry: ${msg}`);
  }
}
export async function retryPendingCommits() {
  for (const r of q<{ date: string }>("SELECT date FROM rounds WHERE commit_memo IS NOT NULL AND commit_sig IS NULL AND status!='open' ORDER BY date")) await commitRound(r.date);
}

export function proofFor_(date: string, userId: number) {
  const r = getRound(date);
  const d = getDraft(userId, date);
  if (!r || !d || !d.leaf || !r.merkle_root) return null;
  const leaves = q<{ leaf: string }>('SELECT leaf FROM entries WHERE round_date=? AND leaf IS NOT NULL', date).map((x) => x.leaf);
  const tree = buildTree(leaves);
  const proof = proofFor(tree, d.leaf);
  if (!proof) return null;
  return { date, userId, coinIds: d.coinIds, nonce: d.nonce, leaf: d.leaf, proof, root: tree.root };
}

// ---------------------------------------------------------------- scoring
export const scoringDueMs = (date: string) => cutoffMs(date) + DAY_MS + 5 * 60_000;

export async function scoreRound(date: string): Promise<{ players: number } | null> {
  const r = getRound(date);
  if (!r || r.status !== 'locked') return null;
  if (now() < scoringDueMs(date)) return null;
  const snaps = daySnapshots(date);
  const stats = dayStats(snaps);
  const entries = q<{ user_id: number }>('SELECT user_id FROM entries WHERE round_date=? AND leaf IS NOT NULL', date);
  const picksBy = new Map<number, string[]>();
  const counts = new Map<string, number>();
  for (const e of entries) {
    const ids = q<{ coin_id: string }>('SELECT coin_id FROM picks WHERE round_date=? AND user_id=? ORDER BY slot', date, e.user_id).map((x) => x.coin_id);
    picksBy.set(e.user_id, ids);
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const prevDate = addDays(date, -1);
  const results: { userId: number; s: RoundScore }[] = [];
  tx(() => {
    for (const e of entries) {
      const prev = one<{ streak: number }>('SELECT streak FROM scores WHERE round_date=? AND user_id=?', prevDate, e.user_id);
      const s = scoreEntry({ coinIds: picksBy.get(e.user_id)!, stats, pickCounts: counts, totalPlayers: entries.length, minPlayersForContrarian: config.minPlayersForContrarian, previousStreak: prev?.streak ?? 0 });
      run('INSERT OR REPLACE INTO scores(round_date,user_id,total,hits,streak,detail) VALUES(?,?,?,?,?,?)', date, e.user_id, s.total, s.hits, s.streak, JSON.stringify(s));
      results.push({ userId: e.user_id, s });
    }
    // A hash of everything the scores were derived from: the day's snapshots and the scores themselves.
    const resultsHash = sha256hex(JSON.stringify({ date, snaps: snaps.map((x) => [x.ts, x.coins.map((c) => `${c.rank}:${c.coinId}`)]), scores: results.map((x) => [x.userId, x.s.total]).sort() }));
    run("UPDATE rounds SET status='scored', scored_at=?, results_hash=?, n_players=? WHERE date=?", now(), resultsHash, entries.length, date);
  });
  try {
    const row = getRound(date)!;
    const res = await memoSender(memoForResults(date, row.results_hash!));
    run('UPDATE rounds SET results_sig=? WHERE date=?', res.signature, date);
  } catch (e) { console.warn('[results memo] skipped:', (e as Error).message.split('\n')[0].slice(0, 120)); }
  return { players: entries.length };
}

// ---------------------------------------------------------------- read models
export interface BoardRow { userId: number; name: string; total: number; hits: number; rank: number; streak?: number; me?: boolean }
const displayName = (u: { first_name: string; username: string | null }) => u.first_name.slice(0, 22);

export function dailyBoard(date: string, limit = 50): BoardRow[] {
  const rows = q<{ user_id: number; first_name: string; username: string | null; total: number; hits: number; streak: number }>(
    `SELECT s.user_id, u.first_name, u.username, s.total, s.hits, s.streak FROM scores s JOIN users u ON u.id=s.user_id WHERE s.round_date=? ORDER BY s.total DESC, s.hits DESC, u.created_at ASC LIMIT ?`, date, limit);
  return rows.map((r, i) => ({ userId: r.user_id, name: displayName(r), total: r.total, hits: r.hits, streak: r.streak, rank: i + 1 }));
}

export function seasonInfo(date = liveRoundDate()) { return seasonOf(date, config.seasonStart, config.seasonDays); }
export function seasonBoard(date = liveRoundDate(), limit = 50): BoardRow[] {
  const s = seasonInfo(date);
  const rows = q<{ id: number; first_name: string; username: string | null; total: number; hits: number }>(
    `SELECT u.id, u.first_name, u.username,
       COALESCE((SELECT SUM(total) FROM scores WHERE user_id=u.id AND round_date BETWEEN ? AND ?),0) + COALESCE((SELECT SUM(points) FROM bonuses WHERE user_id=u.id AND date BETWEEN ? AND ?),0) AS total,
       COALESCE((SELECT SUM(hits) FROM scores WHERE user_id=u.id AND round_date BETWEEN ? AND ?),0) AS hits
     FROM users u WHERE total > 0 ORDER BY total DESC, hits DESC, u.created_at ASC LIMIT ?`, s.start, s.end, s.start, s.end, s.start, s.end, limit);
  return rows.map((r, i) => ({ userId: r.id, name: displayName(r), total: r.total, hits: r.hits, rank: i + 1 }));
}
export function userSeasonTotals(userId: number, date = liveRoundDate()) {
  const s = seasonInfo(date);
  const score = one<{ t: number; h: number; n: number }>('SELECT COALESCE(SUM(total),0) t, COALESCE(SUM(hits),0) h, COUNT(*) n FROM scores WHERE user_id=? AND round_date BETWEEN ? AND ?', userId, s.start, s.end)!;
  const bonus = one<{ t: number }>('SELECT COALESCE(SUM(points),0) t FROM bonuses WHERE user_id=? AND date BETWEEN ? AND ?', userId, s.start, s.end)!.t;
  const better = one<{ c: number }>('SELECT COUNT(*) c FROM (SELECT u.id, COALESCE((SELECT SUM(total) FROM scores WHERE user_id=u.id AND round_date BETWEEN ? AND ?),0)+COALESCE((SELECT SUM(points) FROM bonuses WHERE user_id=u.id AND date BETWEEN ? AND ?),0) AS tot FROM users u) WHERE tot > ?', s.start, s.end, s.start, s.end, score.t + bonus)!.c;
  return { season: s, total: score.t + bonus, bonus, hits: score.h, rounds: score.n, rank: score.t + bonus > 0 ? better + 1 : null };
}
export const referralStats = (userId: number) => one<{ invited: number; active: number }>('SELECT COUNT(*) invited, (SELECT COUNT(DISTINCT user_id) FROM bonuses WHERE reason=\'referral\' AND user_id=?) active FROM users WHERE ref_by=?', userId, userId)!;

export function crowd(date: string, limit = 8) {
  const total = one<{ c: number }>('SELECT COUNT(*) c FROM entries WHERE round_date=?', date)!.c;
  const rows = q<{ coin_id: string; n: number }>('SELECT coin_id, COUNT(*) n FROM picks WHERE round_date=? GROUP BY coin_id ORDER BY n DESC, coin_id LIMIT ?', date, limit);
  return { players: total, top: rows.map((r) => ({ coin: getCoin(r.coin_id)!, picks: r.n, share: total ? r.n / total : 0 })).filter((x) => x.coin) };
}

/** Progress of a (live or scored) round for one player: which picks have trended so far? */
export function liveResult(userId: number, date: string) {
  const d = getDraft(userId, date);
  if (!d) return null;
  const stats = dayStats(daySnapshots(date));
  return d.coinIds.map((id) => ({ coin: getCoin(id)!, hit: (stats.get(id)?.appearances ?? 0) > 0, bestRank: stats.get(id)?.bestRank ?? null, appearances: stats.get(id)?.appearances ?? 0 }));
}
export function savedScore(userId: number, date: string): RoundScore | null {
  const r = one<{ detail: string }>('SELECT detail FROM scores WHERE round_date=? AND user_id=?', date, userId);
  return r ? (JSON.parse(r.detail) as RoundScore) : null;
}
export function currentStreak(userId: number, today = liveRoundDate()): number {
  // streak as of the latest scored round (yesterday or the day before)
  for (const d of [addDays(today, -1), addDays(today, -2)]) {
    const r = one<{ streak: number }>('SELECT streak FROM scores WHERE round_date=? AND user_id=?', d, userId);
    if (r) return r.streak;
  }
  return 0;
}
export const stats = () => ({
  players: one<{ c: number }>('SELECT COUNT(*) c FROM users')!.c,
  rounds: one<{ c: number }>("SELECT COUNT(*) c FROM rounds WHERE status='scored'")!.c,
  snapshots: one<{ c: number }>('SELECT COUNT(*) c FROM snapshots')!.c,
  drafts: one<{ c: number }>('SELECT COUNT(*) c FROM entries')!.c,
});
export const _dayStartMs = dayStartMs;
