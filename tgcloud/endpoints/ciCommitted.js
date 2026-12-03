// CI reports the Solana signatures it got: { items: [{ kind: 'round'|'results', date, signature, cluster } | { kind, date, error }] }
import { admin } from '../lib/endpoint.js';
import { recordMemo } from '../lib/store.js';

export default admin(async (input) => {
  let n = 0;
  for (const it of Array.isArray(input.items) ? input.items : []) {
    if ((it.kind !== 'round' && it.kind !== 'results') || !/^\d{4}-\d{2}-\d{2}$/.test(String(it.date))) continue;
    await recordMemo({ kind: it.kind, date: it.date, signature: it.signature ? String(it.signature).slice(0, 100) : undefined, cluster: it.cluster ? String(it.cluster).slice(0, 20) : undefined, error: it.error });
    n++;
  }
  return { recorded: n };
});
