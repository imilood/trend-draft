// Public dataset export for CI: every hourly trending snapshot of one UTC day. Data by CoinGecko.
import { admin, EndpointError, DATE_RE } from '../lib/endpoint.js';
import { all } from '../lib/db.js';

export default admin(async (input) => {
  const date = String(input.date ?? '');
  if (!DATE_RE.test(date)) throw new EndpointError('Bad date', { code: 'bad_date' });
  const snaps = await all`SELECT id, ts, source FROM snapshots WHERE day=${date} ORDER BY ts`;
  const out = [];
  for (const s of snaps) {
    const coins = await all`SELECT rank, coin_id AS id, symbol, name, mcap_rank AS mcapRank, price, change24h FROM snapshot_coins WHERE snapshot_id=${s.id} ORDER BY rank`;
    out.push({ ts: new Date(s.ts).toISOString(), source: s.source, coins });
  }
  const res = { date, attribution: 'Data by CoinGecko (https://www.coingecko.com)', snapshots: out };
  console.log('TDJSON:' + JSON.stringify(res));
  return res;
});
