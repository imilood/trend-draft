import { player, coinOut } from '../lib/endpoint.js';
import * as S from '../lib/store.js';

export default player(async (input, { user }) => {
  const ids = Array.isArray(input.coinIds) ? input.coinIds.map(String) : [];
  const d = await S.saveDraft(user.id, ids);
  return { ok: true, date: d.date, coins: (await S.coinsByIds(d.coinIds)).map((c) => coinOut(c)), cardUrl: null };
});
