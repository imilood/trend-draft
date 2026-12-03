import { devUser, devRef, tg } from './tg';

export interface Coin { id: string; symbol: string; name: string; thumb: string | null; mcapRank: number | null; price: number | null; change24h: number | null; trendingRank?: number | null }
export interface CommitInfo { root: string; memo: string; signature: string | null; cluster: string; explorerUrl: string | null; pending: boolean; error: string | null }
export interface RoundPub { date: string; status: string; cutoffMs: number; nEntries: number | null; lockedAt: number | null; commit: CommitInfo | null; results: { hash: string; signature: string | null; players: number } | null }
export interface PickScore { coinId: string; hit: boolean; bestRank: number | null; appearances: number; base: number; rankBonus: number; pickShare: number; contrarian: number; points: number; coin: Coin }
export interface Score { picks: PickScore[]; hits: number; perfect: number; streak: number; streakBonus: number; total: number; contrarianActive: boolean }
export interface BoardRow { userId: number; name: string; total: number; hits: number; rank: number; streak?: number }
export interface Me {
  user: { id: number; name: string; onboarded: boolean; muted: boolean; refCode: string };
  now: number;
  open: RoundPub & { msLeft: number; draft: { coins: Coin[]; updatedAt: number } | null };
  live: RoundPub & { picks: { coin: Coin; hit: boolean; bestRank: number | null; appearances: number }[] | null; crowd: (Coin & { picks: number; share: number })[] };
  last: { date: string; score: Score; picks: PickScore[]; cardUrl: string | null; round: RoundPub } | null;
  lastDate: string; streak: number;
  season: { season: { n: number; start: string; end: string }; total: number; bonus: number; hits: number; rounds: number; rank: number | null };
  referral: { link: string; invited: number; earned?: number; pointsPerInvite: number; cap: number };
  stats: { players: number; rounds: number; snapshots: number; drafts: number };
  rules: { draftSize: number; minPlayersForContrarian: number };
  contests?: ContestView[];
  gate?: { member: boolean; channel: string; url: string };
}
export type ContestId = '1h' | '4h' | '1d' | '7d';
export interface ContestView { id: ContestId; label: string; ms: number; boardMs: number; open: Me['open']; live: Me['live'] & { endsMs?: number }; last: Me['last']; lastDate: string; streak: number }

/**
 * Two backends behind one set of calls:
 *  - serverless (default): Telegram Serverless endpoints, called with Telegram.WebApp.Serverless.call (init data is verified by the platform).
 *    Outside Telegram (local dev / screenshots) the same endpoints are reached as POST /api/<name> on scripts/tgcloud-local/server.mjs.
 *  - node (legacy, build with VITE_BACKEND=node): the Express API in server/.
 */
const BACKEND: string = (import.meta.env.VITE_BACKEND as string | undefined) ?? 'serverless';
type SlCall = (name: string, input: object, cb: (err: { type?: string; message?: string; parameters?: { code?: string } } | null, res?: unknown) => void) => void;
const slCall = (window as unknown as { Telegram?: { WebApp?: { Serverless?: { call?: SlCall } } } }).Telegram?.WebApp?.Serverless?.call;

export class ApiError extends Error { constructor(public status: number, public code: string, msg?: string) { super(msg ?? code); } }

function devHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (tg?.initData) h['x-tg-init-data'] = tg.initData;
  else if (devUser) { h['x-dev-user'] = devUser; if (devRef) h['x-dev-ref'] = devRef; }
  return h;
}
async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...init, headers: { ...devHeaders(), ...(init?.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, String(body.error ?? body.code ?? 'error').toLowerCase(), body.message);
  return body as T;
}

export function call<T>(name: string, input: Record<string, unknown> = {}, legacy?: () => Promise<T>): Promise<T> {
  if (BACKEND === 'node' && legacy) return legacy();
  if (tg?.initData && slCall) {
    return new Promise<T>((resolve, reject) => {
      (window as unknown as { Telegram: { WebApp: { Serverless: { call: SlCall } } } }).Telegram.WebApp.Serverless.call(name, input, (err, res) => {
        if (err) reject(new ApiError(0, String(err.parameters?.code ?? err.type ?? 'error').toLowerCase(), err.message)); else resolve(res as T);
      });
    });
  }
  return http<T>(`/api/${name}`, { method: 'POST', body: JSON.stringify(input) });
}

export const getMe = () => call<Me>('me', {}, () => http<Me>('/api/me'));
export const getCoins = (tab: string) => call<{ coins: Coin[]; snapshotAt: number | null }>('coins', { tab }, () => http(`/api/coins?tab=${tab}`));
export const searchCoins = (q: string) => call<{ coins: Coin[] }>('searchCoins', { q }, () => http(`/api/coins/search?q=${encodeURIComponent(q)}`));
export const saveDraft = (coinIds: string[], contest: ContestId = '1d') => call<{ ok: boolean; date: string; coins: Coin[]; cardUrl: string | null }>('saveDraft', { coinIds, contest }, () => http('/api/draft', { method: 'PUT', body: JSON.stringify({ coinIds }) }));
export const markOnboarded = () => call('markOnboarded', {}, () => http('/api/onboarded', { method: 'POST', body: '{}' }));
export const getBoard = (scope: 'daily' | 'season', date?: string, contest: ContestId = '1d') => call<{ scope: string; date: string; season: { n: number; start: string; end: string }; rows: BoardRow[] }>('leaderboard', { scope, contest, ...(date ? { date } : {}) }, () => http(`/api/leaderboard?scope=${scope}${date ? `&date=${date}` : ''}`));
export const getMyProof = (date: string) => call<{ date: string; userId: number; coinIds: string[]; nonce: string; leaf: string; proof: string[]; root: string; valid: boolean }>('myProof', { date }, () => http(`/api/verify/${date}/me`));
export const getChain = (date: string) => call<{ committed: boolean; root?: string; onchain?: string; onchainMemo?: string | null; expectedMemo?: string; explorerUrl?: string | null; signature?: string | null; cluster?: string }>('chain', { date }, () => http(`/api/verify/${date}`));
export const withDev = (url: string) => url;
export const prepareShare = () => call<{ id: string; link: string }>('prepareShare', {});
export const checkMembership = () => call<{ member: boolean; channel: string; url: string }>('checkMembership', {});
