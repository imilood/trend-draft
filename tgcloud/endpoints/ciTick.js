// Called hourly by GitHub Actions: `tgcloud run endpoints/ciTick '{}' --ctx '{ initData: { user: { id: 0 } } }'`.
// Runs the same tick() as the lazy path (forced, bigger outbox batch) and returns the Solana memos still to be posted.
import { admin } from '../lib/endpoint.js';
import { tick } from '../lib/tick.js';
import { pendingMemos, stats } from '../lib/store.js';

export default admin(async (input) => {
  const did = await tick({ force: true, maxSend: Math.min(Number(input.maxSend ?? 40), 100) });
  const pending = await pendingMemos();
  const out = { did, pending, stats: await stats() };
  console.log('TDJSON:' + JSON.stringify(out)); // easy to grep out of the CLI output
  return out;
});
