import { player, DATE_RE, liveRoundDate, addDays } from '../lib/endpoint.js';
import * as S from '../lib/store.js';

export default player(async (input) => {
  const scope = input.scope === 'season' ? 'season' : 'daily';
  const date = DATE_RE.test(String(input.date ?? '')) ? String(input.date) : addDays(liveRoundDate(), -1);
  return { scope, date, season: S.seasonInfo(), rows: scope === 'season' ? await S.seasonBoard(liveRoundDate(), 50) : await S.dailyBoard(date, 50) };
});
