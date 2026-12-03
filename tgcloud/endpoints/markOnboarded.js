import { player } from '../lib/endpoint.js';
import { setOnboarded } from '../lib/store.js';
export default player(async (_in, { user }) => { await setOnboarded(user.id); return { ok: true }; }, { gate: false });
