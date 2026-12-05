// Posts round commitments to Solana from inside the Worker: no web3.js, just WebCrypto Ed25519 + a hand-built legacy transaction.
// The committer secret key lives in the Worker secret SOLANA_SECRET_KEY (JSON array of 64 bytes). Devnet by default.
import { pendingMemos, recordMemo } from '../tgcloud/lib/store.js';
import { kvGet } from '../tgcloud/lib/db.js';

const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const ALPHA = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function b58encode(bytes) {
  let n = 0n; for (const b of bytes) n = (n << 8n) | BigInt(b);
  let s = ''; while (n > 0n) { s = ALPHA[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = '1' + s; else break; }
  return s;
}
export function b58decode(str) {
  let n = 0n; for (const c of str) { const i = ALPHA.indexOf(c); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of str) { if (c === '1') out.unshift(0); else break; }
  return Uint8Array.from(out);
}
const PKCS8 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

/** Build and sign a legacy transaction with one Memo instruction. Returns { raw (base64), signature (base58), payer }. */
export async function signMemoTx(secretJson, memo, blockhash) {
  const sk = Uint8Array.from(JSON.parse(secretJson));
  const payer = sk.slice(32, 64);
  const key = await crypto.subtle.importKey('pkcs8', concat(PKCS8, sk.slice(0, 32)), { name: 'Ed25519' }, false, ['sign']);
  const data = new TextEncoder().encode(memo);
  if (data.length > 500) throw new Error('memo too long');
  const msg = concat(Uint8Array.from([1, 0, 1, 2]), payer, b58decode(MEMO_PROGRAM), b58decode(blockhash), Uint8Array.from([1, 1, 1, 0, data.length]), data);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, msg));
  const tx = concat(Uint8Array.from([1]), sig, msg);
  let bin = ''; for (const b of tx) bin += String.fromCharCode(b);
  return { raw: btoa(bin), signature: b58encode(sig), payer: b58encode(payer) };
}

const RPCS = {
  devnet: [
    'https://api.devnet.solana.com',
    'https://solana-devnet.api.onfinality.io/public',
    'https://devnet.rpcpool.com',
    'https://solana-devnet.g.alchemy.com/v2/demo',
  ],
  'mainnet-beta': ['https://api.mainnet-beta.solana.com'],
};
async function rpc(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${String(j.error.message).slice(0, 160)}`);
  return j.result;
}
async function rpcUrls(cluster) {
  const pref = await kvGet('solana_rpc');
  const list = [...(RPCS[cluster] || RPCS.devnet)];
  if (pref) list.unshift(pref);
  return [...new Set(list)];
}

/** Cron hook: post every pending memo (max 6 per run). Silent no-op without a key. */
export async function postPendingMemos(env, { max = 6, cluster = 'devnet' } = {}) {
  if (!env.SOLANA_SECRET_KEY) return { skipped: 'no key' };
  const urls = await rpcUrls(cluster);
  const pending = (await pendingMemos()).slice(0, max);
  const done = [];
  for (const m of pending) {
    let last = '';
    let ok = false;
    for (const url of urls) {
      try {
        const { value } = await rpc(url, 'getLatestBlockhash', [{ commitment: 'finalized' }]);
        const { raw, signature } = await signMemoTx(env.SOLANA_SECRET_KEY, m.memo, value.blockhash);
        const sent = await rpc(url, 'sendTransaction', [raw, { encoding: 'base64', preflightCommitment: 'confirmed' }]);
        await recordMemo({ kind: m.kind, date: m.date, signature: sent || signature, cluster });
        done.push({ kind: m.kind, date: m.date, signature: sent || signature });
        ok = true;
        break;
      } catch (e) {
        last = String(e?.message ?? e);
        console.warn('memo failed', m.kind, m.date, url, last);
      }
    }
    if (!ok) {
      if (!/no record of a prior credit|insufficient|AccountNotFound|InvalidAccountForFee/i.test(last)) await recordMemo({ kind: m.kind, date: m.date, error: last });
      break;
    }
  }
  return { done };
}
