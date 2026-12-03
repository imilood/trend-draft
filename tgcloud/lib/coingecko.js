// CoinGecko client: /search/trending (the scoring source), /coins/markets (prices) and /search.
// Runs through the platform fetch. There is no timer in the isolate, so there are no sleeps or retries inside one call:
// failures are retried on a later invocation (see tick.js). Responses are cached in the kv table.
import { fetch } from 'sdk';
import { kvGet, kvSet, run } from './db.js';
import { now } from './clock.js';

async function settings() {
  const plan = (await kvGet('cg_plan')) || 'public'; // public | demo | pro
  const key = (await kvGet('cg_key')) || '';
  return { plan, key, base: plan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3' };
}

async function cgGet(pathAndQuery, ttlMs) {
  const cacheKey = 'cg:' + pathAndQuery;
  const hit = await kvGet(cacheKey);
  if (hit && ttlMs > 0) {
    const i = hit.indexOf('|');
    if (now() - Number(hit.slice(0, i)) < ttlMs) return JSON.parse(hit.slice(i + 1));
  }
  const s = await settings();
  const headers = { accept: 'application/json', 'user-agent': 'trend-draft/0.2 (telegram mini app)' };
  if (s.key) headers[s.plan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = s.key;
  const res = await fetch(s.base + pathAndQuery, { headers });
  if (!res.ok) throw new Error(`CoinGecko ${res.status} for ${pathAndQuery.split('?')[0]}`);
  const text = await res.text();
  const v = JSON.parse(text);
  if (text.length < 120_000) await kvSet(cacheKey, `${now()}|${text}`);
  return v;
}

const num = (x) => (x === undefined || x === null || x === '' || Number.isNaN(Number(x)) ? null : Number(x));
const qs = (o) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

export async function fetchTrending() {
  const s = await settings();
  const raw = await cgGet(s.plan === 'pro' ? '/search/trending?show_max=coins' : '/search/trending', 50_000);
  const coins = raw.coins.map((c, i) => ({
    rank: i + 1, id: c.item.id, symbol: (c.item.symbol ?? '').toUpperCase(), name: c.item.name,
    thumb: c.item.small ?? c.item.thumb ?? c.item.large ?? null,
    mcapRank: c.item.market_cap_rank ?? null,
    price: num(c.item.data?.price),
    change24h: num(c.item.data?.price_change_percentage_24h?.usd),
  }));
  return { coins, source: s.plan };
}

const fromMarket = (m) => ({
  id: m.id, symbol: String(m.symbol).toUpperCase(), name: m.name, thumb: m.image ?? null,
  mcapRank: m.market_cap_rank ?? null, price: m.current_price ?? null, change24h: m.price_change_percentage_24h ?? null,
});
export async function fetchMarkets({ ids, page = 1, perPage = 250 } = {}) {
  const q = { vs_currency: 'usd', order: 'market_cap_desc', per_page: perPage, page, sparkline: 'false', price_change_percentage: '24h' };
  if (ids?.length) q.ids = ids.join(',');
  return (await cgGet(`/coins/markets?${qs(q)}`, 5 * 60_000)).map(fromMarket);
}

export async function searchCoins(query) {
  const q = String(query ?? '').trim().slice(0, 40);
  if (!q) return [];
  const raw = await cgGet(`/search?query=${encodeURIComponent(q)}`, 10 * 60_000);
  return raw.coins.slice(0, 12).map((c) => ({
    id: c.id, symbol: String(c.symbol).toUpperCase(), name: c.name, thumb: c.thumb ?? c.large ?? null,
    mcapRank: c.market_cap_rank ?? null, price: null, change24h: null,
  }));
}

export async function saveCoins(list) {
  const t = now();
  for (const c of list) {
    await run`INSERT INTO coins(id,symbol,name,thumb,mcap_rank,price,change24h,updated_at) VALUES(${c.id},${c.symbol},${c.name},${c.thumb},${c.mcapRank},${c.price},${c.change24h},${t})
      ON CONFLICT(id) DO UPDATE SET symbol=excluded.symbol,name=excluded.name,thumb=COALESCE(excluded.thumb,coins.thumb),
      mcap_rank=COALESCE(excluded.mcap_rank,coins.mcap_rank),price=COALESCE(excluded.price,coins.price),
      change24h=COALESCE(excluded.change24h,coins.change24h),updated_at=excluded.updated_at`;
  }
}
