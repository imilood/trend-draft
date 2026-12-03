import { player, coinOut, roundPublic, rules, referralRules, now, openRoundDate, liveRoundDate, addDays, cutoffMs } from '../lib/endpoint.js';
import * as S from '../lib/store.js';
import { shareLink } from '../lib/links.js';

export default player(async (_in, { user }) => {
  const uid = user.id;
  const open = openRoundDate(), live = liveRoundDate(), last = addDays(live, -1);
  const draft = await S.getDraft(uid, open);
  const lastScore = await S.savedScore(uid, last);
  const ref = await S.referralStats(uid);
  const liveRes = await S.liveResult(uid, live);
  const crowd = await S.crowd(live, 5);
  const lastPicks = [];
  for (const p of lastScore?.picks ?? []) { const c = await S.getCoin(p.coinId); lastPicks.push({ ...p, coin: coinOut(c ?? { id: p.coinId, symbol: p.coinId, name: p.coinId }) }); }
  return {
    user: { id: user.id, name: user.first_name, onboarded: !!user.onboarded, muted: !!user.muted, refCode: user.ref_code },
    now: now(),
    open: { ...(await roundPublic(open)), msLeft: Math.max(0, cutoffMs(open) - now()), draft: draft ? { coins: (await S.coinsByIds(draft.coinIds)).map((c) => coinOut(c)), updatedAt: draft.updatedAt } : null },
    live: { ...(await roundPublic(live)), picks: liveRes?.map((p) => ({ coin: coinOut(p.coin), hit: p.hit, bestRank: p.bestRank, appearances: p.appearances })) ?? null, crowd: crowd.top.map((x) => ({ ...coinOut(x.coin), picks: x.picks, share: x.share })) },
    last: lastScore ? { date: last, score: lastScore, picks: lastPicks, cardUrl: null, round: await roundPublic(last) } : null,
    lastDate: last,
    streak: await S.currentStreak(uid), season: await S.userSeasonTotals(uid),
    referral: { link: await shareLink(user.ref_code), invited: ref.invited, ...referralRules },
    stats: await S.stats(), attribution: 'Data by CoinGecko',
    rules: rules(),
  };
});
