// Shared plumbing for endpoints: identify the caller (platform-verified init data), run the lazy tick, map game errors.
import { EndpointError } from 'sdk';
import { DRAFT_SIZE, MIN_PLAYERS_CONTRARIAN, REFERRAL_POINTS, REFERRAL_CAP, SOLANA_CLUSTER } from './config.js';
import { now, cutoffMs, openRoundDate, liveRoundDate, addDays } from './clock.js';
import { tick } from './tick.js';
import * as S from './store.js';
import { isMember } from './gate.js';
import { explorerTx } from './links.js';

export { EndpointError };
export { KEY_RE } from './contests.js';
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Endpoint for a Mini App player. `opts.tick: false` skips the lazy tick (e.g. for admin calls). */
export function player(fn, opts = {}) {
  return async (input, ctx) => {
    const tg = ctx?.initData?.user;
    if (!tg?.id) throw new EndpointError('Open this from Telegram', { code: 'no_user' });
    const sp = ctx.initData.start_param;
    const user = await S.upsertUser(tg, typeof sp === 'string' && sp.startsWith('ref_') ? sp : null);
    if (opts.gate !== false && !(await isMember(user.id))) throw new EndpointError('Join the channel first', { code: 'not_member' });
    try { await tick(); } catch (e) { console.warn('[tick] error', String(e?.message ?? e).slice(0, 160)); }
    try { return await fn(input ?? {}, { user, ctx }); }
    catch (e) { if (e instanceof S.GameError) throw new EndpointError(e.message, { code: e.code }); throw e; }
  };
}

/** Admin endpoints are for CI (`tgcloud run ... --ctx '{initData:{user:{id:0}}}'`). Telegram user ids are always > 0 and the platform verifies init data for real callers, so only the holder of the CLI token can reach id 0. */
export function admin(fn) {
  return async (input, ctx) => {
    if (ctx?.initData?.user?.id !== 0) throw new EndpointError('Not found', { code: 'forbidden' });
    return fn(input ?? {}, ctx);
  };
}

export const coinOut = (c, extra = {}) => ({ id: c.id, symbol: c.symbol, name: c.name, thumb: c.thumb, mcapRank: c.mcap_rank, price: c.price, change24h: c.change24h, ...extra });

export async function roundPublic(date) {
  const r = await S.getRound(date);
  const cluster = r?.commit_cluster ?? SOLANA_CLUSTER;
  return {
    date,
    status: r?.status ?? 'open',
    cutoffMs: cutoffMs(date),
    nEntries: r?.n_entries ?? null,
    lockedAt: r?.locked_at ?? null,
    commit: r?.merkle_root ? {
      root: r.merkle_root, memo: r.commit_memo, signature: r.commit_sig, cluster,
      explorerUrl: r.commit_sig ? explorerTx(r.commit_sig, cluster) : null,
      pending: !r.commit_sig, error: r.commit_error,
    } : null,
    results: r?.status === 'scored' ? { hash: r.results_hash, signature: r.results_sig, players: r.n_players } : null,
  };
}
export const rules = () => ({ draftSize: DRAFT_SIZE, minPlayersForContrarian: MIN_PLAYERS_CONTRARIAN });
export const referralRules = { pointsPerInvite: REFERRAL_POINTS, cap: REFERRAL_CAP };
export { now, openRoundDate, liveRoundDate, addDays, cutoffMs };
