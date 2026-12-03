import { player, coinOut } from '../lib/endpoint.js';
import { all } from '../lib/db.js';
import * as S from '../lib/store.js';

export default player(async (input) => {
  const tab = ['trending', 'movers', 'top'].includes(input.tab) ? input.tab : 'trending';
  const tr = await S.trendingNow();
  const trRank = new Map(tr.map((c) => [c.id, c.rank]));
  let rows;
  if (tab === 'trending') rows = tr;
  else if (tab === 'movers') rows = await all`SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE mcap_rank IS NOT NULL AND mcap_rank<=250 AND change24h IS NOT NULL ORDER BY ABS(change24h) DESC LIMIT 24`;
  else rows = await all`SELECT id,symbol,name,thumb,mcap_rank,price,change24h FROM coins WHERE mcap_rank IS NOT NULL ORDER BY mcap_rank LIMIT 60`;
  return { tab, snapshotAt: (await S.lastSnapshot())?.ts ?? null, coins: rows.map((c) => coinOut(c, { trendingRank: trRank.get(c.id) ?? null })) };
});
