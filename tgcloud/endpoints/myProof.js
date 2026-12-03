// Proof that MY picks are inside the merkle root posted on Solana. The Mini App re-checks it in the browser (WebCrypto).
import { player, EndpointError, DATE_RE } from '../lib/endpoint.js';
import { verifyProof } from '../lib/merkle.js';
import * as S from '../lib/store.js';

export default player(async (input, { user }) => {
  const date = String(input.date ?? '');
  if (!DATE_RE.test(date)) throw new EndpointError('Bad date', { code: 'bad_date' });
  const p = await S.proofForUser(date, user.id);
  if (!p) throw new EndpointError('No proof yet', { code: 'no_proof_yet' });
  return { ...p, valid: verifyProof(p.leaf, p.proof, p.root), scheme: 'leaf = sha256("td1|" + date + "|" + userId + "|" + sortedCoinIds.join(",") + "|" + nonce); parents = sha256(min(a,b) + max(a,b))' };
});
