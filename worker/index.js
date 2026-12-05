// Trend Draft on Cloudflare Workers: static Mini App (assets binding) + POST /api/<endpoint> (Telegram initData HMAC) + POST /bot (webhook) + hourly cron.
import { setEnv, EndpointError, BotApiError } from 'sdk';
import { tick } from '../tgcloud/lib/tick.js';
import { pendingMemos, stats } from '../tgcloud/lib/store.js';
import { postPendingMemos } from './solana.js';
import { kvSet } from '../tgcloud/lib/db.js';
import message from '../tgcloud/handlers/message.js';
import myChatMember from '../tgcloud/handlers/my_chat_member.js';
import callbackQuery from '../tgcloud/handlers/callback_query.js';
import inlineQuery from '../tgcloud/handlers/inline_query.js';

import { registry } from './registry.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const enc = new TextEncoder();
const hmac = async (key, data) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), data));
const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Verify Telegram WebApp initData (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app). */
export async function verifyInitData(raw, botToken, maxAgeSec = 86400, nowMs = Date.now()) {
  const p = new URLSearchParams(raw);
  const h = p.get('hash'); if (!h) return null;
  p.delete('hash');
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = await hmac(enc.encode('WebAppData'), enc.encode(botToken));
  if (hex(await hmac(secret, enc.encode(check))) !== h) return null;
  const age = nowMs / 1000 - Number(p.get('auth_date') ?? 0);
  if (!(age < maxAgeSec)) return null;
  const user = JSON.parse(p.get('user') ?? 'null'); if (!user?.id) return null;
  return { user, start_param: p.get('start_param') ?? undefined };
}
const safeEq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function handleApi(req, env, name) {
  const fn = registry[name];
  if (!fn || name.startsWith('ci')) return json({ ok: false, code: 'not_found', error_code: 404, description: 'Not found' }, 404);
  // The Telegram client's own SDK (Telegram.WebApp.Serverless.call) POSTs here with `Authorization: TMA <base64 initData>` and expects
  // an envelope { ok, result } / { ok:false, error_code, description, parameters }. Our own fetch path sends `x-tg-init-data` and plain JSON.
  const auth = req.headers.get('authorization') ?? '';
  const envelope = /^TMA /i.test(auth);
  let raw = req.headers.get('x-tg-init-data') ?? '';
  if (!raw && envelope) { try { raw = atob(auth.slice(4).trim()); } catch { raw = ''; } }
  const ok = (result) => json(envelope ? { ok: true, result } : result);
  const fail = (status, code, message, type = 'EndpointError') => json(envelope ? { ok: false, error_code: status, error_type: type, description: message, parameters: { code } } : { code, message }, status);
  const initData = await verifyInitData(raw, env.BOT_TOKEN);
  if (!initData) {
    console.warn('api unauthorized', name, JSON.stringify({ envelope, rawLen: raw.length, ua: (req.headers.get('user-agent') ?? '').slice(0, 60) }));
    return fail(401, 'UNAUTHORIZED', 'Open this from Telegram', 'Unauthorized');
  }
  let input = {}; try { input = await req.json(); } catch { /* empty body */ }
  try { return ok(await fn(input, { initData })); }
  catch (e) {
    if (e instanceof EndpointError) return fail(400, e.parameters?.code ?? 'ENDPOINT_ERROR', e.description);
    const msg = `${new Date().toISOString()} ${name} uid=${initData.user.id} ${String(e?.stack ?? e).slice(0, 300)}`;
    console.error('endpoint error', msg);
    try { await kvSet('last_api_error', msg); } catch { /* ignore */ }
    return fail(500, 'internal', 'Internal error', 'InternalError');
  }
}

async function handleUpdate(upd) {
  try {
    if (upd.message) await message(upd.message, {});
    else if (upd.my_chat_member) await myChatMember(upd.my_chat_member, {});
    else if (upd.callback_query) await callbackQuery(upd.callback_query, {});
    else if (upd.inline_query) await inlineQuery(upd.inline_query, {});
  } catch (e) {
    const msg = `${new Date().toISOString()} ${String(e?.description ?? e?.message ?? e).slice(0, 300)}`;
    console.error('update failed', msg);
    await kvSet('last_bot_error', msg).catch(() => {});
    throw e;
  }
}

export default {
  async fetch(req, env, ctx) {
    setEnv(env);
    const url = new URL(req.url);
    if (url.pathname === '/healthz') { const s = await stats().catch((e) => ({ error: String(e.message).slice(0, 80) })); return json({ ok: true, stats: s }); }
    // Manual trigger for the same path as cron (tick + Solana memos). Protected by the webhook secret.
    if (url.pathname === '/cron' && req.method === 'POST') {
      if (!safeEq(req.headers.get('x-telegram-bot-api-secret-token') ?? '', env.WEBHOOK_SECRET ?? '\0')) return json({ ok: false }, 401);
      const did = await tick({ force: true, maxSend: 40 });
      const memos = await postPendingMemos(env);
      return json({ ok: true, did, memos, pending: (await pendingMemos()).length, stats: await stats() });
    }
    if (url.pathname === '/bot' && req.method === 'POST') {
      if (!safeEq(req.headers.get('x-telegram-bot-api-secret-token') ?? '', env.WEBHOOK_SECRET ?? '\0')) return json({ ok: false }, 401);
      const upd = await req.json();
      ctx.waitUntil(handleUpdate(upd).catch((e) => console.error('update failed', String(e?.stack ?? e).slice(0, 400))));
      return json({ ok: true });
    }
    if (url.pathname.startsWith('/api/') && req.method === 'POST') return handleApi(req, env, url.pathname.slice(5));
    return env.ASSETS.fetch(req);
  },
  async scheduled(_evt, env, ctx) {
    setEnv(env);
    ctx.waitUntil((async () => { const did = await tick({ force: true, maxSend: 40 }); console.log('cron tick', did.join(',') || 'nothing', JSON.stringify(await stats()), 'pendingMemos', (await pendingMemos()).length); try { console.log('memos', JSON.stringify(await postPendingMemos(env))); } catch (e) { console.warn('memo hook', String(e).slice(0, 200)); } })());
  },
};
export { kvSet, BotApiError };
