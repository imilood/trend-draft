import { player, DATE_RE, liveRoundDate, addDays } from '../lib/endpoint.js';
import { contestById } from '../lib/contests.js';
import * as S from '../lib/store.js';

export default player(async (input) => {
  const c = contestById(String(input.contest ?? '1d'));
  if (c && c.id !== '1d') return { scope: 'contest', contest: c.id, label: c.label, periodMs: c.board, rows: await S.contestBoard(c.id, 50) };
  const scope = input.scope === 'season' ? 'season' : 'daily';
  const date = DATE_RE.test(String(input.date ?? '')) ? String(input.date) : addDays(liveRoundDate(), -1);
  return { scope, contest: '1d', date, season: S.seasonInfo(), rows: scope === 'season' ? await S.seasonBoard(liveRoundDate(), 50) : await S.dailyBoard(date, 50) };
});
