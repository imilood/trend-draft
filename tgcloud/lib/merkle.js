// Tiny sorted-pair merkle tree (sha256). Commits a whole round's picks in one 32-byte root. Same scheme as the Node build.
import { sha256hex } from './sha256.js';

export { sha256hex };
const hashPair = (a, b) => (a <= b ? sha256hex(a + b) : sha256hex(b + a));

/** Leaf commitment for one player's draft. The nonce stops anyone guessing a draft from the leaf. */
export function leafFor(date, userId, coinIds, nonce) {
  return sha256hex(`td1|${date}|${userId}|${[...coinIds].sort().join(',')}|${nonce}`);
}

export function buildTree(leaves) {
  if (leaves.length === 0) return { root: sha256hex('td1|empty'), levels: [[]] };
  let level = [...leaves].sort();
  const levels = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i]); // odd node is promoted
    level = next;
    levels.push(level);
  }
  return { root: level[0], levels };
}

export function proofFor(tree, leaf) {
  let idx = tree.levels[0].indexOf(leaf);
  if (idx < 0) return null;
  const proof = [];
  for (let l = 0; l < tree.levels.length - 1; l++) {
    const level = tree.levels[l];
    const sib = idx % 2 === 0 ? idx + 1 : idx - 1;
    if (sib < level.length) proof.push(level[sib]);
    idx = Math.floor(idx / 2);
  }
  return proof;
}

export function verifyProof(leaf, proof, root) {
  let h = leaf;
  for (const p of proof) h = hashPair(h, p);
  return h === root;
}

/** Text written into the Solana Memo instruction. Short, human readable, parseable. */
export const memoForRound = (date, count, root) => `td1:${date}:${count}:${root}`;
export const memoForResults = (date, hash) => `td1r:${date}:${hash}`;
