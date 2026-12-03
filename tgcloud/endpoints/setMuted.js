import { player } from '../lib/endpoint.js';
import { setMuted } from '../lib/store.js';
export default player(async (input, { user }) => { await setMuted(user.id, !!input.muted); return { ok: true }; });
