import { player, coinOut, roundPublic, EndpointError, DATE_RE } from '../lib/endpoint.js';
import { get } from '../lib/db.js';
import * as S from '../lib/store.js';

export default player(async (input, { user }) => {
  const date = String(input.date ?? '');
  if (!DATE_RE.test(date)) throw new EndpointError('Bad date', { code: 'bad_date' });
  const sc = await S.savedScore(user.id, date);
  const picks = [];
  for (const p of sc?.picks ?? []) { const c = await S.getCoin(p.coinId); picks.push({ ...p, coin: coinOut(c ?? { id: p.coinId, symbol: p.coinId, name: p.coinId }) }); }
  const n = (await get`SELECT COUNT(*) c FROM scores WHERE round_date=${date}`).c;
  return { date, round: await roundPublic(date), score: sc && { ...sc, picks }, board: await S.dailyBoard(date, 10), players: n, cardUrl: null };
});
