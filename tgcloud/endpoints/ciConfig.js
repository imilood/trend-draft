// Set runtime settings stored in the kv table, e.g. '{ app_url: "https://app123.tgcloud.ai/", cg_key: "..." }'. Secrets are never echoed back.
import { admin, EndpointError } from '../lib/endpoint.js';
import { kvSet, kvGet } from '../lib/db.js';

const KEYS = ['app_url', 'miniapp_short', 'main_app', 'cg_plan', 'cg_key', 'solana_rpc'];
export default admin(async (input) => {
  const set = [];
  for (const k of Object.keys(input)) {
    if (!KEYS.includes(k)) throw new EndpointError(`Unknown key ${k}`, { code: 'bad_key' });
    await kvSet(k, String(input[k]));
    set.push(k);
  }
  const state = {};
  for (const k of KEYS) state[k] = k === 'cg_key' ? ((await kvGet(k)) ? '(set)' : '(unset)') : ((await kvGet(k)) ?? null);
  return { set, state };
});
