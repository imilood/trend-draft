// Offline CoinGecko: serves the bundled fixture coins through the shim's fetch hook (real data captured once).
import fs from 'node:fs';
const file = new URL('../../server/fixtures/coins.json', import.meta.url);
const coins = JSON.parse(fs.readFileSync(file, 'utf8'));

function trending(hour) {
  const pool = coins.slice(0, 150);
  const mk = (seed) => { let x = seed || 1; return () => { x = (x * 48271) % 2147483647; return x / 2147483647; }; };
  const pick = (rnd, n, used) => { const out = []; while (out.length < n && used.size < pool.length) { const i = Math.floor(Math.pow(rnd(), 0.9) * pool.length); if (!used.has(i)) { used.add(i); out.push(i); } } return out; };
  const used = new Set();
  const core = pick(mk(Math.floor(hour / 12) + 11), 11, used); // changes twice a day
  const churn = pick(mk(hour + 101), 4, used); // changes every hour
  return [...core, ...churn].map((i) => pool[i]);
}
const json = (v) => ({ ok: true, status: 200, json: async () => v, text: async () => JSON.stringify(v) });

export function installOfflineCoinGecko() {
  globalThis.__tdFetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/search/trending')) {
      const hour = Math.floor((globalThis.__tdNow ?? Date.now()) / 3_600_000);
      return json({ coins: trending(hour).map((c) => ({ item: { id: c.id, symbol: c.symbol, name: c.name, small: c.thumb, market_cap_rank: c.mcapRank, data: { price: c.price, price_change_percentage_24h: { usd: c.change24h } } } })) });
    }
    if (u.pathname.endsWith('/coins/markets')) {
      const ids = u.searchParams.get('ids')?.split(',');
      const list = ids ? coins.filter((c) => ids.includes(c.id)) : coins.slice(0, Number(u.searchParams.get('per_page') ?? 250));
      return json(list.map((c) => ({ id: c.id, symbol: c.symbol, name: c.name, image: c.thumb, market_cap_rank: c.mcapRank, current_price: c.price, price_change_percentage_24h: c.change24h })));
    }
    if (u.pathname.endsWith('/search')) {
      const q = (u.searchParams.get('query') ?? '').toLowerCase();
      return json({ coins: coins.filter((c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)).slice(0, 12).map((c) => ({ id: c.id, symbol: c.symbol, name: c.name, market_cap_rank: c.mcapRank, thumb: c.thumb })) });
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => '{}' };
  };
}
