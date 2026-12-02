// Re-computes the merkle proof in the browser with WebCrypto, so players do not have to trust our server's "valid: true".
const enc = new TextEncoder();
async function sha256hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function verifyInBrowser(p: { date: string; userId: number; coinIds: string[]; nonce: string; leaf: string; proof: string[]; root: string }) {
  const leaf = await sha256hex(`td1|${p.date}|${p.userId}|${[...p.coinIds].sort().join(',')}|${p.nonce}`);
  let h = leaf;
  for (const s of p.proof) h = h <= s ? await sha256hex(h + s) : await sha256hex(s + h);
  return { leafOk: leaf === p.leaf, rootOk: h === p.root, leaf, computedRoot: h };
}
