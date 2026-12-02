// CoinGecko API client: /search/trending (the scoring source), /coins/markets (prices) and /search.
// Works on the free public API with no key; set COINGECKO_API_KEY (+ COINGECKO_PLAN=demo|pro) for higher limits.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { db } from './db.ts';
import { now } from './clock.ts';

export interface CgCoin {
  id: string; symbol: string; name: string; thumb: string | null;
  mcapRank: number | null; price: number | null; change24h: number | null;
}
export interface TrendingCoin extends CgCoin { rank: number }

const BASE = config.cgPlan === 'pro' ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
function headers(): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/json', 'user-agent': 'trend-draft/0.1 (+telegram mini app)' };
  if (config.cgKey) h[config.cgPlan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = config.cgKey;
  return h;
}

// --- tiny rate limiter + cache (the public API allows only a handful of calls per minute) ---
let last = 0;
const MIN_GAP_MS = config.cgPlan === 'public' ? 2500 : config.cgPlan === 'demo' ? 2200 : 150;
async function throttle() {
  const wait = last + MIN_GAP_MS - Date.now();
  last = Math.max(Date.now(), last + MIN_GAP_MS);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}
const cache = new Map<string, { at: number; v: unknown }>();
async function get<T>(pathAndQuery: string, ttlMs: number): Promise<T> {
  const hit = cache.get(pathAndQuery);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as T;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    await throttle();
    try {
      const res = await fetch(BASE + pathAndQuery, { headers: headers(), signal: AbortSignal.timeout(20_000) });
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 8000 * (attempt + 1))); lastErr = new Error('CoinGecko 429'); continue; }
      if (!res.ok) throw new Error(`CoinGecko ${res.status} for ${pathAndQuery.split('?')[0]}`);
      const v = (await res.json()) as T;
      cache.set(pathAndQuery, { at: Date.now(), v });
      return v;
    } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 1500)); }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// --- fixtures for tests / offline demo (real CoinGecko data captured once) ---
const fixtureFile = path.resolve(import.meta.dirname, 'fixtures/coins.json');
let fixtureCache: CgCoin[] | null = null;
export function fixtureCoins(): CgCoin[] {
  if (!fixtureCache) fixtureCache = fs.existsSync(fixtureFile) ? JSON.parse(fs.readFileSync(fixtureFile, 'utf8')) : [];
  return fixtureCache!;
}
/** Deterministic pseudo-trending list (offline/simulation only): a slowly changing core plus hourly churn, like the real list. */
export function fixtureTrending(hour: number): TrendingCoin[] {
  const pool = fixtureCoins().slice(0, 150);
  const mk = (seed: number) => { let x = seed || 1; return () => { x = (x * 48271) % 2147483647; return x / 2147483647; }; };
  const pick = (rnd: () => number, n: number, used: Set<number>) => {
    const out: number[] = [];
    while (out.length < n && used.size < pool.length) {
      const i = Math.floor(Math.pow(rnd(), 0.9) * pool.length);
      if (!used.has(i)) { used.add(i); out.push(i); }
    }
    return out;
  };
  const used = new Set<number>();
  const core = pick(mk(Math.floor(hour / 12) + 11), 11, used); // changes twice a day
  const churn = pick(mk(hour + 101), 4, used);              // changes every hour
  return [...core, ...churn].map((i, k) => ({ ...pool[i], rank: k + 1 }));
}

const upsertCoin = db.prepare(`INSERT INTO coins(id,symbol,name,thumb,mcap_rank,price,change24h,updated_at) VALUES(?,?,?,?,?,?,?,?)
  ON CONFLICT(id) DO UPDATE SET symbol=excluded.symbol,name=excluded.name,thumb=COALESCE(excluded.thumb,coins.thumb),
  mcap_rank=COALESCE(excluded.mcap_rank,coins.mcap_rank),price=COALESCE(excluded.price,coins.price),
  change24h=COALESCE(excluded.change24h,coins.change24h),updated_at=excluded.updated_at`);
export function saveCoins(coins: CgCoin[]) {
  const t = now();
  for (const c of coins) upsertCoin.run(c.id, c.symbol, c.name, c.thumb, c.mcapRank, c.price, c.change24h, t);
}

interface RawTrending { coins: { item: { id: string; symbol: string; name: string; small?: string; thumb?: string; large?: string; market_cap_rank?: number | null; data?: { price?: number | string; price_change_percentage_24h?: { usd?: number } } } }[] }
export async function fetchTrending(): Promise<{ coins: TrendingCoin[]; source: string }> {
  if (config.cgOffline) return { coins: fixtureTrending(Math.floor(now() / 3_600_000)), source: 'fixture' };
  const q = config.cgPlan === 'pro' ? '/search/trending?show_max=coins' : '/search/trending';
  const raw = await get<RawTrending>(q, 60_000);
  const coins = raw.coins.map((c, i): TrendingCoin => ({
    rank: i + 1, id: c.item.id, symbol: (c.item.symbol ?? '').toUpperCase(), name: c.item.name,
    thumb: c.item.small ?? c.item.thumb ?? c.item.large ?? null,
    mcapRank: c.item.market_cap_rank ?? null,
    price: c.item.data?.price !== undefined ? Number(c.item.data.price) : null,
    change24h: c.item.data?.price_change_percentage_24h?.usd ?? null,
  }));
  return { coins, source: config.cgPlan };
}

interface RawMarket { id: string; symbol: string; name: string; image?: string; market_cap_rank?: number | null; current_price?: number | null; price_change_percentage_24h?: number | null }
const fromMarket = (m: RawMarket): CgCoin => ({
  id: m.id, symbol: m.symbol.toUpperCase(), name: m.name, thumb: m.image ?? null,
  mcapRank: m.market_cap_rank ?? null, price: m.current_price ?? null, change24h: m.price_change_percentage_24h ?? null,
});
export async function fetchMarkets(opts: { ids?: string[]; page?: number; perPage?: number } = {}): Promise<CgCoin[]> {
  if (config.cgOffline) {
    const f = fixtureCoins();
    return opts.ids ? f.filter((c) => opts.ids!.includes(c.id)) : f.slice(0, opts.perPage ?? 250);
  }
  const p = new URLSearchParams({ vs_currency: 'usd', order: 'market_cap_desc', per_page: String(opts.perPage ?? 250), page: String(opts.page ?? 1), sparkline: 'false', price_change_percentage: '24h' });
  if (opts.ids?.length) p.set('ids', opts.ids.join(','));
  return (await get<RawMarket[]>(`/coins/markets?${p}`, 5 * 60_000)).map(fromMarket);
}

interface RawSearch { coins: { id: string; name: string; symbol: string; market_cap_rank?: number | null; thumb?: string; large?: string }[] }
export async function searchCoins(q: string): Promise<CgCoin[]> {
  const query = q.trim().slice(0, 40);
  if (!query) return [];
  if (config.cgOffline) {
    const ql = query.toLowerCase();
    return fixtureCoins().filter((c) => c.name.toLowerCase().includes(ql) || c.symbol.toLowerCase().includes(ql)).slice(0, 12);
  }
  const raw = await get<RawSearch>(`/search?query=${encodeURIComponent(query)}`, 10 * 60_000);
  return raw.coins.slice(0, 12).map((c) => ({
    id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, thumb: c.thumb ?? c.large ?? null,
    mcapRank: c.market_cap_rank ?? null, price: null, change24h: null,
  }));
}
