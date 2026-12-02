import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.ts';
import { db } from './db.ts';
import { now, openRoundDate, liveRoundDate, cutoffMs, addDays } from './clock.ts';
import { requireUser } from './auth.ts';
import * as R from './rounds.ts';
import * as sol from './solana.ts';
import { searchCoins, saveCoins } from './coingecko.ts';
import { resultCard, draftCard, boardCard } from './cards.ts';
import { verifyProof } from './merkle.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const coinOut = (c: R.CoinRow, extra: Record<string, unknown> = {}) => ({ id: c.id, symbol: c.symbol, name: c.name, thumb: c.thumb, mcapRank: c.mcap_rank, price: c.price, change24h: c.change24h, ...extra });

export function shareLink(refCode: string): string {
  if (config.botUsername && config.miniAppShortName) return `https://t.me/${config.botUsername}/${config.miniAppShortName}?startapp=ref_${refCode}`;
  if (config.botUsername) return `https://t.me/${config.botUsername}?start=ref_${refCode}`;
  return `${config.publicUrl || 'http://localhost:' + config.port}/?ref=${refCode}`;
}

function roundPublic(date: string) {
  const r = R.getRound(date);
  const cluster = r?.commit_cluster ?? config.solanaCluster;
  return {
    date,
    status: r?.status ?? 'open',
    cutoffMs: cutoffMs(date),
    nEntries: r?.n_entries ?? null,
    lockedAt: r?.locked_at ?? null,
    commit: r?.merkle_root ? {
      root: r.merkle_root, memo: r.commit_memo, signature: r.commit_sig, cluster,
      explorerUrl: r.commit_sig && cluster !== 'simulated' ? sol.explorerTx(r.commit_sig, cluster as never) : null,
      pending: !r.commit_sig, error: r.commit_error,
    } : null,
    results: r?.status === 'scored' ? { hash: r.results_hash, signature: r.results_sig, players: r.n_players } : null,
  };
}

export function buildApi() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '20kb' }));

  app.get('/healthz', (_req, res) => { res.json({ ok: true, now: new Date(now()).toISOString(), stats: R.stats() }); });

  // ------------------------------------------------------------ public data (no login)
  app.get('/api/public/summary', async (_req, res) => {
    const open = openRoundDate(), live = liveRoundDate();
    res.json({
      now: now(), openRound: roundPublic(open), liveRound: roundPublic(live), stats: R.stats(),
      season: R.seasonInfo(), seasonTop: R.seasonBoard(live, 10),
      solana: { cluster: config.solanaCluster, committer: await sol.committerAddress().catch(() => null) },
      attribution: 'Data by CoinGecko',
    });
  });
  app.get('/api/round/:date', (req, res) => {
    if (!DATE_RE.test(req.params.date)) return void res.status(400).json({ error: 'bad_date' });
    const r = roundPublic(req.params.date);
    res.json({ ...r, crowd: now() >= cutoffMs(req.params.date) ? R.crowd(req.params.date).top.map((x) => ({ ...coinOut(x.coin), picks: x.picks, share: x.share })) : null });
  });
  // On-chain check: does the memo on Solana equal what our database says was committed?
  const verifyCache = new Map<string, { at: number; v: unknown }>();
  app.get('/api/verify/:date', async (req, res) => {
    const date = req.params.date;
    if (!DATE_RE.test(date)) return void res.status(400).json({ error: 'bad_date' });
    const round = R.getRound(date);
    if (!round?.merkle_root) return void res.json({ date, committed: false });
    let onchain: 'match' | 'mismatch' | 'unreachable' | 'pending' | 'simulated' = 'pending';
    let memo: string | null = null;
    if (round.commit_sig && round.commit_cluster === 'simulated') onchain = 'simulated';
    else if (round.commit_sig) {
      const hit = verifyCache.get(date);
      if (hit && Date.now() - hit.at < 300_000) return void res.json(hit.v);
      memo = await sol.readMemo(round.commit_sig);
      onchain = memo === null ? 'unreachable' : memo === round.commit_memo ? 'match' : 'mismatch';
    }
    const v = { date, committed: true, root: round.merkle_root, expectedMemo: round.commit_memo, onchainMemo: memo, onchain, signature: round.commit_sig, cluster: round.commit_cluster, explorerUrl: round.commit_sig && round.commit_cluster !== 'simulated' ? sol.explorerTx(round.commit_sig, round.commit_cluster as never) : null };
    if (onchain === 'match' || onchain === 'mismatch') verifyCache.set(date, { at: Date.now(), v });
    res.json(v);
  });
  // Dataset: every hourly trending snapshot, as JSON. Free for anyone to reuse (attribution: Data by CoinGecko).
  app.get('/api/dataset/trending/:date', (req, res) => {
    if (!DATE_RE.test(req.params.date)) return void res.status(400).json({ error: 'bad_date' });
    const snaps = db.prepare('SELECT id, ts, source FROM snapshots WHERE day=? ORDER BY ts').all(req.params.date) as { id: number; ts: number; source: string }[];
    res.json({ date: req.params.date, attribution: 'Data by CoinGecko (https://www.coingecko.com)', snapshots: snaps.map((s) => ({ ts: new Date(s.ts).toISOString(), source: s.source, coins: db.prepare('SELECT rank, coin_id AS id, symbol, name, mcap_rank AS mcapRank, price, change24h FROM snapshot_coins WHERE snapshot_id=? ORDER BY rank').all(s.id) })) });
  });
  app.get('/api/dataset/trending.csv', (_req, res) => {
    const rows = db.prepare(`SELECT s.ts, sc.rank, sc.coin_id, sc.symbol, sc.name, sc.mcap_rank, sc.price, sc.change24h FROM snapshot_coins sc JOIN snapshots s ON s.id=sc.snapshot_id ORDER BY s.ts, sc.rank`).all() as Record<string, string | number | null>[];
    res.type('text/csv').send('ts,rank,coin_id,symbol,name,mcap_rank,price_usd,change24h_pct\n' + rows.map((r) => [new Date(Number(r.ts)).toISOString(), r.rank, r.coin_id, r.symbol, JSON.stringify(r.name ?? ''), r.mcap_rank ?? '', r.price ?? '', r.change24h ?? ''].join(',')).join('\n'));
  });
  app.get('/api/leaderboard', (req, res) => {
    const scope = req.query.scope === 'season' ? 'season' : 'daily';
    const date = DATE_RE.test(String(req.query.date ?? '')) ? String(req.query.date) : addDays(liveRoundDate(), -1);
    res.json({ scope, date, season: R.seasonInfo(), rows: scope === 'season' ? R.seasonBoard(liveRoundDate(), 50) : R.dailyBoard(date, 50) });
  });

  // ------------------------------------------------------------ cards (public images)
  const png = (res: Response, buf: Buffer | null) => buf ? void res.type('image/png').set('cache-control', 'public, max-age=300').send(buf) : void res.status(404).json({ error: 'not_found' });
  app.get('/card/result/:date/:uid.png', async (req, res) => { png(res, DATE_RE.test(req.params.date) ? await resultCard(Number(req.params.uid), req.params.date) : null); });
  app.get('/card/draft/:date/:uid.png', async (req, res) => { png(res, DATE_RE.test(req.params.date) ? await draftCard(Number(req.params.uid), req.params.date) : null); });
  app.get('/card/board/:scope/:date.png', async (req, res) => { png(res, DATE_RE.test(req.params.date) ? await boardCard(req.params.date, req.params.scope === 'season' ? 'season' : 'daily') : null); });

  // ------------------------------------------------------------ authenticated
  const auth = express.Router();
  auth.use(requireUser);

  auth.get('/me', (req, res) => {
    const uid = req.userId!;
    const u = R.getUser(uid)!;
    const open = openRoundDate(), live = liveRoundDate(), last = addDays(live, -1);
    const draft = R.getDraft(uid, open);
    const lastScore = R.savedScore(uid, last);
    const ref = R.referralStats(uid);
    res.json({
      user: { id: u.id, name: u.first_name, onboarded: !!u.onboarded, muted: !!u.muted, refCode: u.ref_code },
      now: now(),
      open: { ...roundPublic(open), msLeft: Math.max(0, cutoffMs(open) - now()), draft: draft ? { coins: R.coinsByIds(draft.coinIds).map((c) => coinOut(c)), updatedAt: draft.updatedAt } : null },
      live: { ...roundPublic(live), picks: R.liveResult(uid, live)?.map((p) => ({ coin: coinOut(p.coin), hit: p.hit, bestRank: p.bestRank, appearances: p.appearances })) ?? null, crowd: R.crowd(live, 5).top.map((x) => ({ ...coinOut(x.coin), picks: x.picks, share: x.share })) },
      last: lastScore ? { date: last, score: lastScore, picks: lastScore.picks.map((p) => ({ ...p, coin: coinOut(R.getCoin(p.coinId)!) })), cardUrl: `/card/result/${last}/${uid}.png`, round: roundPublic(last) } : null,
      lastDate: last,
      streak: R.currentStreak(uid), season: R.userSeasonTotals(uid),
      referral: { link: shareLink(u.ref_code), invited: ref.invited, pointsPerInvite: R.REFERRAL_POINTS, cap: R.REFERRAL_CAP },
      stats: R.stats(), attribution: 'Data by CoinGecko',
      rules: { draftSize: config.draftSize, minPlayersForContrarian: config.minPlayersForContrarian },
    });
  });
  auth.post('/onboarded', (req, res) => { R.setOnboarded(req.userId!); res.json({ ok: true }); });
  auth.post('/mute', (req, res) => { R.setMuted(req.userId!, !!req.body?.muted); res.json({ ok: true }); });

  auth.get('/coins', (req, res) => {
    const tab = String(req.query.tab ?? 'trending');
    const tr = R.trendingNow();
    const trRank = new Map(tr.map((c) => [c.id, c.rank]));
    let rows: R.CoinRow[];
    if (tab === 'trending') rows = tr;
    else if (tab === 'movers') rows = db.prepare('SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE mcap_rank IS NOT NULL AND mcap_rank<=250 AND change24h IS NOT NULL ORDER BY ABS(change24h) DESC LIMIT 24').all() as unknown as R.CoinRow[];
    else rows = db.prepare('SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE mcap_rank IS NOT NULL ORDER BY mcap_rank LIMIT 60').all() as unknown as R.CoinRow[];
    res.json({ tab, snapshotAt: R.lastSnapshot()?.ts ?? null, coins: rows.map((c) => coinOut(c, { trendingRank: trRank.get(c.id) ?? null })) });
  });
  const searchHits = new Map<number, number[]>();
  auth.get('/coins/search', async (req, res) => {
    const uid = req.userId!;
    const hits = (searchHits.get(uid) ?? []).filter((t) => Date.now() - t < 60_000);
    if (hits.length >= 12) return void res.status(429).json({ error: 'slow_down' });
    hits.push(Date.now()); searchHits.set(uid, hits);
    try {
      const found = await searchCoins(String(req.query.q ?? ''));
      saveCoins(found);
      const tr = new Map(R.trendingNow().map((c) => [c.id, c.rank]));
      res.json({ coins: found.map((c) => coinOut({ id: c.id, symbol: c.symbol, name: c.name, thumb: c.thumb, mcap_rank: c.mcapRank, price: c.price, change24h: c.change24h }, { trendingRank: tr.get(c.id) ?? null })) });
    } catch { res.status(502).json({ error: 'coingecko_unavailable' }); }
  });

  auth.put('/draft', async (req, res) => {
    try {
      const ids = Array.isArray(req.body?.coinIds) ? (req.body.coinIds as unknown[]).map(String) : [];
      const d = await R.saveDraft(req.userId!, ids);
      res.json({ ok: true, date: d.date, coins: R.coinsByIds(d.coinIds).map((c) => coinOut(c)), cardUrl: `/card/draft/${d.date}/${req.userId}.png` });
    } catch (e) {
      if (e instanceof R.GameError) return void res.status(e.status).json({ error: e.code, message: e.message });
      console.error(e); res.status(500).json({ error: 'server_error' });
    }
  });

  auth.get('/results/:date', (req, res) => {
    const date = req.params.date;
    if (!DATE_RE.test(date)) return void res.status(400).json({ error: 'bad_date' });
    const uid = req.userId!;
    const sc = R.savedScore(uid, date);
    const board = R.dailyBoard(date, 10);
    const all = db.prepare('SELECT COUNT(*) c FROM scores WHERE round_date=?').get(date) as { c: number };
    res.json({ date, round: roundPublic(date), score: sc && { ...sc, picks: sc.picks.map((p) => ({ ...p, coin: coinOut(R.getCoin(p.coinId)!) })) }, board, players: all.c, cardUrl: sc ? `/card/result/${date}/${uid}.png` : null });
  });

  // Proof that MY picks are inside the merkle root that was posted on Solana. The browser re-checks it with WebCrypto.
  auth.get('/verify/:date/me', (req, res) => {
    const date = req.params.date;
    if (!DATE_RE.test(date)) return void res.status(400).json({ error: 'bad_date' });
    const p = R.proofFor_(date, req.userId!);
    if (!p) return void res.status(404).json({ error: 'no_proof_yet' });
    res.json({ ...p, valid: verifyProof(p.leaf, p.proof, p.root), scheme: 'leaf = sha256("td1|" + date + "|" + userId + "|" + sortedCoinIds.join(",") + "|" + nonce); parents = sha256(min(a,b) + max(a,b))' });
  });

  app.use('/api', auth);

  // ------------------------------------------------------------ static mini-app
  const dist = path.resolve(import.meta.dirname, '../web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get(/^\/(?!api\/|card\/).*/, (_req: Request, res: Response) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.type('text/plain').send('Trend Draft API is running. Build the mini-app with: npm run build:web'));
  }
  return app;
}
