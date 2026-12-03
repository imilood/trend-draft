// Read a memo back from Solana over JSON-RPC so anyone can compare it with our database.
import { fetch } from 'sdk';
import { SOLANA_CLUSTER } from './config.js';
import { kvGet } from './db.js';

const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const RPC = { devnet: 'https://api.devnet.solana.com', testnet: 'https://api.testnet.solana.com', 'mainnet-beta': 'https://api.mainnet-beta.solana.com' };

export async function readMemo(signature, cluster = SOLANA_CLUSTER) {
  try {
    const url = (await kvGet('solana_rpc')) || RPC[cluster] || RPC.devnet;
    const res = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [signature, { encoding: 'jsonParsed', commitment: 'confirmed', maxSupportedTransactionVersion: 0 }] }),
    });
    if (!res.ok) return null;
    const j = await res.json();
    for (const ix of j?.result?.transaction?.message?.instructions ?? []) {
      if (ix.programId === MEMO_PROGRAM && typeof ix.parsed === 'string') return ix.parsed;
    }
    return null;
  } catch { return null; }
}
