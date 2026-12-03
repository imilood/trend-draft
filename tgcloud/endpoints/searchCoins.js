import { player, coinOut, EndpointError, now } from '../lib/endpoint.js';
import { get, run } from '../lib/db.js';
import { searchCoins } from '../lib/coingecko.js';
import { saveCoins } from '../lib/coingecko.js';
import * as S from '../lib/store.js';

export default player(async (input, { user }) => {
  // at most 12 searches per player per minute (CoinGecko's free API is rate limited)
  const minute = Math.floor(now() / 60_000);
  const key = `rl:search:${user.id}`;
  const cur = await get`SELECT v FROM kv WHERE k=${key}`;
  const [m, n] = cur ? String(cur.v).split(':').map(Number) : [0, 0];
  const count = m === minute ? n : 0;
  if (count >= 12) throw new EndpointError('Slow down a little', { code: 'slow_down' });
  await run`INSERT INTO kv(k,v) VALUES(${key},${`${minute}:${count + 1}`}) ON CONFLICT(k) DO UPDATE SET v=excluded.v`;
  let found;
  try { found = await searchCoins(String(input.q ?? '')); } catch { throw new EndpointError('CoinGecko is unavailable right now', { code: 'coingecko_unavailable' }); }
  await saveCoins(found);
  const tr = new Map((await S.trendingNow()).map((c) => [c.id, c.rank]));
  return { coins: found.map((c) => coinOut({ id: c.id, symbol: c.symbol, name: c.name, thumb: c.thumb, mcap_rank: c.mcapRank, price: c.price, change24h: c.change24h }, { trendingRank: tr.get(c.id) ?? null })) };
});
