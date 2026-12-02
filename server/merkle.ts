// Tiny sorted-pair merkle tree (sha256). Used to commit a whole round's picks in one 32-byte root.
import { createHash } from 'node:crypto';

export const sha256hex = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');
const hashPair = (a: string, b: string): string => (a <= b ? sha256hex(a + b) : sha256hex(b + a));

/** Leaf commitment for one player's draft. The nonce stops anyone guessing a draft from the leaf. */
export function leafFor(date: string, userId: number, coinIds: string[], nonce: string): string {
  return sha256hex(`td1|${date}|${userId}|${[...coinIds].sort().join(',')}|${nonce}`);
}

export interface MerkleTree { root: string; levels: string[][] }

export function buildTree(leaves: string[]): MerkleTree {
  if (leaves.length === 0) return { root: sha256hex('td1|empty'), levels: [[]] };
  let level = [...leaves].sort();
  const levels = [level];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i]); // odd node is promoted
    }
    level = next;
    levels.push(level);
  }
  return { root: level[0], levels };
}

export function proofFor(tree: MerkleTree, leaf: string): string[] | null {
  let idx = tree.levels[0].indexOf(leaf);
  if (idx < 0) return null;
  const proof: string[] = [];
  for (let l = 0; l < tree.levels.length - 1; l++) {
    const level = tree.levels[l];
    const sib = idx % 2 === 0 ? idx + 1 : idx - 1;
    if (sib < level.length) proof.push(level[sib]);
    idx = Math.floor(idx / 2);
  }
  return proof;
}

export function verifyProof(leaf: string, proof: string[], root: string): boolean {
  let h = leaf;
  for (const p of proof) h = hashPair(h, p);
  return h === root;
}

/** Text written into the Solana Memo instruction. Short, human readable, parseable. */
export const memoForRound = (date: string, count: number, root: string) => `td1:${date}:${count}:${root}`;
export const memoForResults = (date: string, hash: string) => `td1r:${date}:${hash}`;
