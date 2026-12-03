import { player, coinOut, roundPublic, rules, referralRules, now, cutoffMs } from '../lib/endpoint.js';
import { CONTESTS, openKey, liveKey, prevKey, roundEnd } from '../lib/contests.js';
import * as S from '../lib/store.js';
import { shareLink } from '../lib/links.js';
import { isMember, gateInfo } from '../lib/gate.js';

/** Everything the Mini App shows for one contest: the open round (draft), the live round and the last scored one. */
async function view(uid, cid) {
  const open = openKey(cid), live = liveKey(cid), last = prevKey(live);
  const draft = await S.getDraft(uid, open);
  const lastScore = await S.savedScore(uid, last);
  const liveRes = await S.liveResult(uid, live);
  const crowd = await S.crowd(live, 5);
  const lastPicks = [];
  for (const p of lastScore?.picks ?? []) { const c = await S.getCoin(p.coinId); lastPicks.push({ ...p, coin: coinOut(c ?? { id: p.coinId, symbol: p.coinId, name: p.coinId }) }); }
  const entries = (await S.getRound(open)) ? (await S.crowd(open, 1)).players : 0;
  return {
    open: { ...(await roundPublic(open)), msLeft: Math.max(0, cutoffMs(open) - now()), nEntries: entries, draft: draft ? { coins: (await S.coinsByIds(draft.coinIds)).map((c) => coinOut(c)), updatedAt: draft.updatedAt } : null },
    live: { ...(await roundPublic(live)), endsMs: roundEnd(live), picks: liveRes?.map((p) => ({ coin: coinOut(p.coin), hit: p.hit, bestRank: p.bestRank, appearances: p.appearances })) ?? null, crowd: crowd.top.map((x) => ({ ...coinOut(x.coin), picks: x.picks, share: x.share })) },
    last: lastScore ? { date: last, score: lastScore, picks: lastPicks, cardUrl: null, round: await roundPublic(last) } : null,
    lastDate: last,
    streak: await S.currentStreak(uid, cid),
  };
}

export default player(async (_in, { user }) => {
  const uid = user.id;
  // not a channel member yet: only the gate screen is shown (the referral was already recorded when the user was created)
  if (!(await isMember(uid))) return { gate: gateInfo(false), user: { id: user.id, name: user.first_name, onboarded: !!user.onboarded, muted: !!user.muted, refCode: user.ref_code }, now: now() };
  const ref = await S.referralStats(uid);
  const views = await Promise.all(CONTESTS.map((c) => view(uid, c.id)));
  const daily = views[CONTESTS.findIndex((c) => c.id === '1d')];
  return {
    user: { id: user.id, name: user.first_name, onboarded: !!user.onboarded, muted: !!user.muted, refCode: user.ref_code },
    now: now(),
    ...daily, // legacy top-level fields = the daily contest
    contests: CONTESTS.map((c, i) => ({ id: c.id, label: c.label, ms: c.ms, boardMs: c.board, ...views[i] })),
    season: await S.userSeasonTotals(uid),
    gate: gateInfo(true),
    referral: { link: await shareLink(user.ref_code), invited: ref.invited, earned: ref.earned, ...referralRules },
    stats: await S.stats(), attribution: 'Data by CoinGecko',
    rules: rules(),
  };
}, { gate: false });
