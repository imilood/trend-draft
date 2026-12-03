import { player } from '../lib/endpoint.js';
import { isMember, gateInfo } from '../lib/gate.js';
export default player(async (_in, { user }) => gateInfo(await isMember(user.id, { force: true })), { gate: false });
