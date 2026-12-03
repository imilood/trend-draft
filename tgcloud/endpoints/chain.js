// On-chain check: does the memo on Solana equal what our database says was committed?
import { player, EndpointError, DATE_RE } from '../lib/endpoint.js';
import { readMemo } from '../lib/chain.js';
import * as S from '../lib/store.js';
import { explorerTx as ex } from '../lib/links.js';

export default player(async (input) => {
  const date = String(input.date ?? '');
  if (!DATE_RE.test(date)) throw new EndpointError('Bad date', { code: 'bad_date' });
  const round = await S.getRound(date);
  if (!round?.merkle_root) return { date, committed: false };
  let onchain = 'pending';
  let memo = null;
  if (round.commit_sig) {
    memo = await readMemo(round.commit_sig, round.commit_cluster ?? undefined);
    onchain = memo === null ? 'unreachable' : memo === round.commit_memo ? 'match' : 'mismatch';
  }
  return { date, committed: true, root: round.merkle_root, expectedMemo: round.commit_memo, onchainMemo: memo, onchain, signature: round.commit_sig, cluster: round.commit_cluster, explorerUrl: round.commit_sig ? ex(round.commit_sig, round.commit_cluster ?? undefined) : null };
});
