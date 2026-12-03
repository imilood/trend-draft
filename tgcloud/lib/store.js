// Round lifecycle on SQLite: snapshot -> draft -> lock (+ merkle root) -> score -> leaderboards.
// No transactions here: every step is written to be safe to repeat (idempotent) and to survive being cut off half way.
import { DRAFT_SIZE, SEASON_START, SEASON_DAYS, MIN_PLAYERS_CONTRARIAN, REFERRAL_POINTS, REFERRAL_CAP } from './config.js';
import { all, get, run } from './db.js';
import { now, utcDate, openRoundDate, liveRoundDate, cutoffMs, addDays, DAY_MS } from './clock.js';
import { fetchTrending, fetchMarkets, saveCoins } from './coingecko.js';
import { buildTree, leafFor, proofFor, memoForRound, memoForResults, sha256hex } from './merkle.js';
import { dayStats, scoreEntry, seasonOf } from './game.js';
import { contestById, openKey, liveKey, keyOf, parseKey, prevKey, roundEnd, windowStart } from './contests.js';

export class GameError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

function randomHex(bytes) {
  const out = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(out);
  else for (let i = 0; i < bytes; i++) out[i] = Math.floor(Math.random() * 256);
  return [...out].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- users
export async function upsertUser(u, refCode) {
  const t = now();
  const existing = await get`SELECT * FROM users WHERE id=${u.id}`;
  const name = String(u.first_name ?? existing?.first_name ?? 'Player').slice(0, 40);
  if (existing) {
    await run`UPDATE users SET username=${u.username ?? null}, first_name=${name}, lang=COALESCE(${u.language_code ?? null},lang), last_seen=${t} WHERE id=${u.id}`;
    return get`SELECT * FROM users WHERE id=${u.id}`;
  }
  let refBy = null;
  if (refCode) {
    const r = await get`SELECT id FROM users WHERE ref_code=${String(refCode).replace(/^ref_/, '')}`;
    if (r && r.id !== u.id) refBy = r.id;
  }
  await run`INSERT OR IGNORE INTO users(id,username,first_name,lang,ref_by,ref_code,created_at,last_seen) VALUES(${u.id},${u.username ?? null},${name},${u.language_code ?? null},${refBy},${randomHex(4)},${t},${t})`;
  return get`SELECT * FROM users WHERE id=${u.id}`;
}
export const getUser = (id) => get`SELECT * FROM users WHERE id=${id}`;
export const setOnboarded = (id) => run`UPDATE users SET onboarded=1 WHERE id=${id}`;
export const setMuted = (id, m) => run`UPDATE users SET muted=${m ? 1 : 0} WHERE id=${id}`;
export async function referralStats(userId) {
  const r = await get`SELECT COUNT(*) c, COALESCE(SUM(points),0) p FROM bonuses WHERE user_id=${userId} AND reason='referral'`;
  return { invited: r.c, earned: r.p };
}

// ---------------------------------------------------------------- coins + snapshots
export const getCoin = (id) => get`SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE id=${id}`;
export async function coinsByIds(ids) {
  const out = [];
  for (const i of ids) { const c = await getCoin(i); if (c) out.push(c); }
  return out;
}

export async function takeSnapshot() {
  const { coins, source } = await fetchTrending();
  const t = now();
  const day = utcDate(t);
  await run`INSERT INTO snapshots(ts,day,source,n_coins) VALUES(${t},${day},${source},${coins.length})`;
  const snap = await get`SELECT id FROM snapshots WHERE ts=${t} AND day=${day} ORDER BY id DESC LIMIT 1`;
  for (const c of coins) {
    await run`INSERT OR IGNORE INTO snapshot_coins(snapshot_id,rank,coin_id,symbol,name,mcap_rank,price,change24h) VALUES(${snap.id},${c.rank},${c.id},${c.symbol},${c.name},${c.mcapRank},${c.price},${c.change24h})`;
  }
  await saveCoins(coins);
  return snap.id;
}
export const lastSnapshot = () => get`SELECT * FROM snapshots ORDER BY ts DESC LIMIT 1`;
export async function trendingNow() {
  const s = await lastSnapshot();
  if (!s) return [];
  return all`SELECT sc.rank, sc.coin_id AS id, COALESCE(c.symbol,sc.symbol) AS symbol, COALESCE(c.name,sc.name) AS name, c.thumb, sc.mcap_rank, sc.price, sc.change24h
    FROM snapshot_coins sc LEFT JOIN coins c ON c.id=sc.coin_id WHERE sc.snapshot_id=${s.id} ORDER BY sc.rank`;
}
/** Snapshots inside a round's window (a UTC day for daily rounds, the contest window otherwise). */
export async function daySnapshots(key) {
  const w = parseKey(key);
  const snaps = await all`SELECT id, ts FROM snapshots WHERE ts>=${w.startMs} AND ts<${w.endMs} ORDER BY ts`;
  const out = [];
  for (const s of snaps) {
    const rows = await all`SELECT coin_id, rank FROM snapshot_coins WHERE snapshot_id=${s.id}`;
    out.push({ ts: s.ts, coins: rows.map((r) => ({ coinId: r.coin_id, rank: r.rank })) });
  }
  return out;
}
export async function refreshUniverse() {
  const coins = await fetchMarkets({ perPage: 250 });
  await saveCoins(coins);
  return coins.length;
}
/** Make sure we know a coin (so a pick can be stored and shown). */
export async function resolveCoin(id) {
  const have = await getCoin(id);
  if (have) return have;
  if (!/^[a-z0-9][a-z0-9._-]{0,80}$/.test(id)) return undefined;
  try { const r = await fetchMarkets({ ids: [id] }); if (r.length) { await saveCoins(r); return await getCoin(id); } } catch { /* ignore */ }
  return undefined;
}

// ---------------------------------------------------------------- rounds + drafts
export async function ensureRound(date) {
  await run`INSERT OR IGNORE INTO rounds(date,status) VALUES(${date}, 'open')`;
  return get`SELECT * FROM rounds WHERE date=${date}`;
}
export const getRound = (date) => get`SELECT * FROM rounds WHERE date=${date}`;

export async function getDraft(userId, date) {
  const e = await get`SELECT nonce, leaf, updated_at FROM entries WHERE round_date=${date} AND user_id=${userId}`;
  if (!e) return null;
  const rows = await all`SELECT coin_id FROM picks WHERE round_date=${date} AND user_id=${userId} ORDER BY slot`;
  return { date, coinIds: rows.map((r) => r.coin_id), nonce: e.nonce, leaf: e.leaf, updatedAt: e.updated_at };
}

export async function saveDraft(userId, coinIds, contest = '1d') {
  if (!contestById(contest)) throw new GameError('bad_contest', 'Unknown contest');
  const date = openKey(contest);
  if (now() >= cutoffMs(date)) throw new GameError('closed', 'This round is locked');
  const ids = [...new Set(coinIds.map((s) => String(s).trim()).filter(Boolean))];
  if (ids.length !== DRAFT_SIZE || ids.length !== coinIds.length) throw new GameError('bad_picks', `Pick exactly ${DRAFT_SIZE} different coins`);
  for (const id of ids) if (!(await resolveCoin(id))) throw new GameError('unknown_coin', `Unknown coin: ${id.slice(0, 40)}`);
  const t = now();
  await ensureRound(date);
  const first = !(await get`SELECT 1 AS x FROM entries WHERE user_id=${userId}`);
  const ex = await get`SELECT nonce FROM entries WHERE round_date=${date} AND user_id=${userId}`;
  if (ex) await run`UPDATE entries SET updated_at=${t}, leaf=NULL WHERE round_date=${date} AND user_id=${userId}`;
  else await run`INSERT OR IGNORE INTO entries(round_date,user_id,nonce,created_at,updated_at) VALUES(${date},${userId},${randomHex(12)},${t},${t})`;
  await run`DELETE FROM picks WHERE round_date=${date} AND user_id=${userId}`;
  for (let i = 0; i < ids.length; i++) await run`INSERT INTO picks(round_date,user_id,slot,coin_id) VALUES(${date},${userId},${i},${ids[i]})`;
  if (first) await grantReferral(userId, utcDate(t));
  return getDraft(userId, date);
}

/** Referral loop: the inviter earns +30 season points when the invitee drafts for the first time (max 10 per season). */
async function grantReferral(inviteeId, date) {
  const u = await getUser(inviteeId);
  if (!u?.ref_by) return;
  const s = seasonOf(date, SEASON_START, SEASON_DAYS);
  const n = (await get`SELECT COUNT(*) c FROM bonuses WHERE user_id=${u.ref_by} AND reason='referral' AND date BETWEEN ${s.start} AND ${s.end}`).c;
  if (n >= REFERRAL_CAP) return;
  await run`INSERT OR IGNORE INTO bonuses(user_id,date,points,reason,ref_user) VALUES(${u.ref_by},${date},${REFERRAL_POINTS},'referral',${inviteeId})`;
}

// ---------------------------------------------------------------- lock + commitment
/** Freeze a round after its cutoff: compute every leaf and the merkle root. The Solana memo is posted by CI (see docs/SERVERLESS.md). */
export async function lockRound(date) {
  const r = await ensureRound(date);
  if (r.status !== 'open') return r;
  if (now() < cutoffMs(date)) throw new GameError('too_early', 'Cutoff not reached');
  const entries = await all`SELECT user_id, nonce FROM entries WHERE round_date=${date} ORDER BY user_id`;
  const leaves = [];
  for (const e of entries) {
    const rows = await all`SELECT coin_id FROM picks WHERE round_date=${date} AND user_id=${e.user_id} ORDER BY slot`;
    const coins = rows.map((x) => x.coin_id);
    if (coins.length !== DRAFT_SIZE) continue;
    const leaf = leafFor(date, e.user_id, coins, e.nonce);
    await run`UPDATE entries SET leaf=${leaf} WHERE round_date=${date} AND user_id=${e.user_id}`;
    leaves.push(leaf);
  }
  const tree = buildTree(leaves);
  const memo = leaves.length ? memoForRound(date, leaves.length, tree.root) : null;
  await run`UPDATE rounds SET status='locked', locked_at=${now()}, n_entries=${leaves.length}, merkle_root=${leaves.length ? tree.root : null}, commit_memo=${memo} WHERE date=${date} AND status='open'`;
  return getRound(date);
}

/** Memos still waiting for a Solana transaction (round commitments and results hashes). */
export async function pendingMemos() {
  const out = [];
  for (const r of await all`SELECT date, commit_memo FROM rounds WHERE commit_memo IS NOT NULL AND commit_sig IS NULL AND status!='open' ORDER BY date`) out.push({ kind: 'round', date: r.date, memo: r.commit_memo });
  for (const r of await all`SELECT date, results_hash FROM rounds WHERE status='scored' AND results_hash IS NOT NULL AND results_sig IS NULL AND n_players > 0 ORDER BY date`) out.push({ kind: 'results', date: r.date, memo: memoForResults(r.date, r.results_hash) });
  return out;
}
export async function recordMemo({ kind, date, signature, cluster, error }) {
  if (kind === 'round') {
    if (signature) await run`UPDATE rounds SET commit_sig=${signature}, commit_cluster=${cluster ?? null}, commit_error=NULL WHERE date=${date} AND commit_sig IS NULL`;
    else await run`UPDATE rounds SET commit_error=${String(error ?? '').slice(0, 200)} WHERE date=${date}`;
  } else if (kind === 'results' && signature) {
    await run`UPDATE rounds SET results_sig=${signature} WHERE date=${date} AND results_sig IS NULL`;
  }
}

export async function proofForUser(date, userId) {
  const r = await getRound(date);
  const d = await getDraft(userId, date);
  if (!r || !d || !d.leaf || !r.merkle_root) return null;
  const leaves = (await all`SELECT leaf FROM entries WHERE round_date=${date} AND leaf IS NOT NULL`).map((x) => x.leaf);
  const tree = buildTree(leaves);
  const proof = proofFor(tree, d.leaf);
  if (!proof) return null;
  return { date, userId, coinIds: d.coinIds, nonce: d.nonce, leaf: d.leaf, proof, root: tree.root };
}

// ---------------------------------------------------------------- scoring
export const scoringDueMs = (key) => roundEnd(key) + 5 * 60_000;

/** Returns the scored players (with their scores) or null when nothing was done. */
export async function scoreRound(date) {
  const r = await getRound(date);
  if (!r || r.status !== 'locked') return null;
  if (now() < scoringDueMs(date)) return null;
  const snaps = await daySnapshots(date);
  // short contests have only a snapshot or two per window: wait (up to 30 min) for one rather than score an empty window
  if (!snaps.length && now() < roundEnd(date) + 30 * 60_000) return null;
  const stats = dayStats(snaps);
  const entries = await all`SELECT user_id FROM entries WHERE round_date=${date} AND leaf IS NOT NULL ORDER BY user_id`;
  const picksBy = new Map();
  const counts = new Map();
  for (const e of entries) {
    const ids = (await all`SELECT coin_id FROM picks WHERE round_date=${date} AND user_id=${e.user_id} ORDER BY slot`).map((x) => x.coin_id);
    picksBy.set(e.user_id, ids);
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const prevDate = prevKey(date);
  const results = [];
  for (const e of entries) {
    const prev = await get`SELECT streak FROM scores WHERE round_date=${prevDate} AND user_id=${e.user_id}`;
    const s = scoreEntry({ coinIds: picksBy.get(e.user_id), stats, pickCounts: counts, totalPlayers: entries.length, minPlayersForContrarian: MIN_PLAYERS_CONTRARIAN, previousStreak: prev?.streak ?? 0 });
    await run`INSERT INTO scores(round_date,user_id,total,hits,streak,detail) VALUES(${date},${e.user_id},${s.total},${s.hits},${s.streak},${JSON.stringify(s)})
      ON CONFLICT(round_date,user_id) DO UPDATE SET total=excluded.total,hits=excluded.hits,streak=excluded.streak,detail=excluded.detail`;
    results.push({ userId: e.user_id, s });
  }
  // A hash of everything the scores were derived from: the day's snapshots and the scores themselves.
  const resultsHash = sha256hex(JSON.stringify({ date, snaps: snaps.map((x) => [x.ts, x.coins.map((c) => `${c.rank}:${c.coinId}`)]), scores: results.map((x) => [x.userId, x.s.total]).sort() }));
  await run`UPDATE rounds SET status='scored', scored_at=${now()}, results_hash=${resultsHash}, n_players=${entries.length} WHERE date=${date} AND status='locked'`;
  return results;
}

// ---------------------------------------------------------------- read models
const displayName = (u) => String(u.first_name).slice(0, 22);

export async function dailyBoard(date, limit = 50) {
  const rows = await all`SELECT s.user_id, u.first_name, u.username, s.total, s.hits, s.streak FROM scores s JOIN users u ON u.id=s.user_id WHERE s.round_date=${date} ORDER BY s.total DESC, s.hits DESC, u.created_at ASC LIMIT ${limit}`;
  return rows.map((r, i) => ({ userId: r.user_id, name: displayName(r), total: r.total, hits: r.hits, streak: r.streak, rank: i + 1 }));
}
/** Board for the short contests: points over their rolling period (24h for hourly and 4h, 28 days for weekly). */
export async function contestBoard(contest, limit = 50) {
  const c = contestById(contest);
  const prefix = `${c.id}:%`;
  const minKey = keyOf(c, windowStart(c, now() - c.board));
  const rows = await all`SELECT s.user_id, u.first_name, SUM(s.total) AS total, SUM(s.hits) AS hits, COUNT(*) AS rounds FROM scores s JOIN users u ON u.id=s.user_id
    WHERE s.round_date LIKE ${prefix} AND s.round_date>=${minKey} GROUP BY s.user_id ORDER BY total DESC, hits DESC, u.created_at ASC LIMIT ${limit}`;
  return rows.map((r, i) => ({ userId: r.user_id, name: displayName(r), total: r.total, hits: r.hits, rounds: r.rounds, rank: i + 1 }));
}
export const seasonInfo = (date = liveRoundDate()) => seasonOf(date, SEASON_START, SEASON_DAYS);
export async function seasonBoard(date = liveRoundDate(), limit = 50) {
  const s = seasonInfo(date);
  const rows = await all`SELECT u.id, u.first_name, u.username,
       COALESCE((SELECT SUM(total) FROM scores WHERE user_id=u.id AND round_date BETWEEN ${s.start} AND ${s.end}),0) + COALESCE((SELECT SUM(points) FROM bonuses WHERE user_id=u.id AND date BETWEEN ${s.start} AND ${s.end}),0) AS total,
       COALESCE((SELECT SUM(hits) FROM scores WHERE user_id=u.id AND round_date BETWEEN ${s.start} AND ${s.end}),0) AS hits
     FROM users u WHERE total > 0 ORDER BY total DESC, hits DESC, u.created_at ASC LIMIT ${limit}`;
  return rows.map((r, i) => ({ userId: r.id, name: displayName(r), total: r.total, hits: r.hits, rank: i + 1 }));
}
export async function userSeasonTotals(userId, date = liveRoundDate()) {
  const s = seasonInfo(date);
  const score = await get`SELECT COALESCE(SUM(total),0) t, COALESCE(SUM(hits),0) h, COUNT(*) n FROM scores WHERE user_id=${userId} AND round_date BETWEEN ${s.start} AND ${s.end}`;
  const bonus = (await get`SELECT COALESCE(SUM(points),0) t FROM bonuses WHERE user_id=${userId} AND date BETWEEN ${s.start} AND ${s.end}`).t;
  const better = (await get`SELECT COUNT(*) c FROM (SELECT u.id, COALESCE((SELECT SUM(total) FROM scores WHERE user_id=u.id AND round_date BETWEEN ${s.start} AND ${s.end}),0)+COALESCE((SELECT SUM(points) FROM bonuses WHERE user_id=u.id AND date BETWEEN ${s.start} AND ${s.end}),0) AS tot FROM users u) WHERE tot > ${score.t + bonus}`).c;
  return { season: s, total: score.t + bonus, bonus, hits: score.h, rounds: score.n, rank: score.t + bonus > 0 ? better + 1 : null };
}

export async function crowd(date, limit = 8) {
  const total = (await get`SELECT COUNT(*) c FROM entries WHERE round_date=${date}`).c;
  const rows = await all`SELECT coin_id, COUNT(*) n FROM picks WHERE round_date=${date} GROUP BY coin_id ORDER BY n DESC, coin_id LIMIT ${limit}`;
  const top = [];
  for (const r of rows) { const coin = await getCoin(r.coin_id); if (coin) top.push({ coin, picks: r.n, share: total ? r.n / total : 0 }); }
  return { players: total, top };
}

/** Progress of a (live or scored) round for one player: which picks have trended so far? */
export async function liveResult(userId, date) {
  const d = await getDraft(userId, date);
  if (!d) return null;
  const stats = dayStats(await daySnapshots(date));
  const out = [];
  for (const id of d.coinIds) { const coin = await getCoin(id); if (coin) out.push({ coin, hit: (stats.get(id)?.appearances ?? 0) > 0, bestRank: stats.get(id)?.bestRank ?? null, appearances: stats.get(id)?.appearances ?? 0 }); }
  return out;
}
export async function savedScore(userId, date) {
  const r = await get`SELECT detail FROM scores WHERE round_date=${date} AND user_id=${userId}`;
  return r ? JSON.parse(r.detail) : null;
}
export async function currentStreak(userId, contest = '1d') {
  const live = liveKey(contest);
  for (const d of [prevKey(live), prevKey(prevKey(live))]) {
    const r = await get`SELECT streak FROM scores WHERE round_date=${d} AND user_id=${userId}`;
    if (r) return r.streak;
  }
  return 0;
}
export async function stats() {
  return {
    players: (await get`SELECT COUNT(*) c FROM users`).c,
    rounds: (await get`SELECT COUNT(*) c FROM rounds WHERE status='scored'`).c,
    snapshots: (await get`SELECT COUNT(*) c FROM snapshots`).c,
    drafts: (await get`SELECT COUNT(*) c FROM entries`).c,
  };
}
export async function rankOnDay(userId, date) {
  const s = await get`SELECT total FROM scores WHERE round_date=${date} AND user_id=${userId}`;
  if (!s) return null;
  const better = (await get`SELECT COUNT(*) c FROM scores WHERE round_date=${date} AND total > ${s.total}`).c;
  const n = (await get`SELECT COUNT(*) c FROM scores WHERE round_date=${date}`).c;
  return { rank: better + 1, of: n };
}
