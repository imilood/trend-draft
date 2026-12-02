// Solana usage: every round's picks are committed as a merkle root in a Memo transaction.
// Devnet by default; set SOLANA_CLUSTER=mainnet-beta (and fund the committer) to go live.
import fs from 'node:fs';
import path from 'node:path';
import bs58 from 'bs58';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction, clusterApiUrl } from '@solana/web3.js';
import { config } from './config.ts';

export const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

let conn: Connection | null = null;
export function connection(): Connection {
  if (!conn) {
    const url = config.solanaRpc || (config.solanaCluster === 'localnet' ? 'http://127.0.0.1:8899' : clusterApiUrl(config.solanaCluster === 'mainnet-beta' ? 'mainnet-beta' : config.solanaCluster));
    conn = new Connection(url, 'confirmed');
  }
  return conn;
}

let kp: Keypair | null = null;
/** Loads the committer keypair from SOLANA_SECRET_KEY or the keypair file; generates a devnet-only one if missing. */
export async function committer(): Promise<Keypair> {
  if (kp) return kp;
  if (config.solanaSecret) {
    const s = config.solanaSecret.trim();
    const bytes = s.startsWith('[') ? Uint8Array.from(JSON.parse(s)) : bs58.decode(s);
    kp = await Keypair.fromSecretKey(bytes);
  } else if (fs.existsSync(config.solanaKeypairPath)) {
    kp = await Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(config.solanaKeypairPath, 'utf8'))));
  } else {
    if (config.solanaCluster === 'mainnet-beta') throw new Error('Refusing to auto-generate a mainnet committer key. Provide SOLANA_SECRET_KEY or SOLANA_KEYPAIR_PATH.');
    kp = await Keypair.generate();
    fs.mkdirSync(path.dirname(config.solanaKeypairPath), { recursive: true });
    fs.writeFileSync(config.solanaKeypairPath, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log(`[solana] generated a devnet committer key at ${config.solanaKeypairPath} (address ${kp.publicKey.toBase58()})`);
  }
  return kp;
}

export const committerAddress = async () => (await committer()).publicKey.toBase58();

export async function balanceSol(): Promise<number> {
  const k = await committer();
  return Number(await connection().getBalance(k.publicKey)) / Number(LAMPORTS_PER_SOL);
}

/** Devnet only: top up the committer if it is nearly empty. Public faucets are flaky, so failure is not fatal. */
export async function ensureFunds(): Promise<void> {
  if (config.solanaCluster !== 'devnet' && config.solanaCluster !== 'testnet') return;
  const k = await committer();
  const bal = Number(await connection().getBalance(k.publicKey));
  if (bal >= 0.01 * Number(LAMPORTS_PER_SOL)) return;
  try {
    const sig = await connection().requestAirdrop(k.publicKey, Number(LAMPORTS_PER_SOL));
    const latest = await connection().getLatestBlockhash();
    await connection().confirmTransaction({ signature: sig, ...latest }, 'confirmed');
    console.log('[solana] devnet airdrop ok');
  } catch (e) {
    console.warn('[solana] devnet airdrop failed (faucet limits are common):', (e as Error).message.slice(0, 120));
  }
}

export interface MemoResult { signature: string; cluster: string }
export async function postMemo(text: string): Promise<MemoResult> {
  if (config.solanaDisabled) throw new Error('SOLANA_DISABLED=1');
  if (new TextEncoder().encode(text).length > 500) throw new Error('memo too long');
  const k = await committer();
  await ensureFunds();
  const ix = new TransactionInstruction({
    keys: [{ pubkey: k.publicKey, isSigner: true, isWritable: false }],
    programId: MEMO_PROGRAM_ID,
    data: new TextEncoder().encode(text),
  });
  const tx = new Transaction().add(ix);
  const signature = await sendAndConfirmTransaction(connection(), tx, [k], { commitment: 'confirmed' });
  return { signature, cluster: config.solanaCluster };
}

/** Reads the memo text of a transaction back from the chain so anyone can compare it to our database. */
export async function readMemo(signature: string): Promise<string | null> {
  try {
    const t = await connection().getParsedTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 } as never);
    if (!t) return null;
    for (const ix of t.transaction.message.instructions as Array<{ programId: PublicKey; parsed?: unknown }>) {
      if (ix.programId.toBase58() === MEMO_PROGRAM_ID.toBase58() && typeof ix.parsed === 'string') return ix.parsed;
    }
    return null;
  } catch { return null; }
}

export const explorerTx = (sig: string, cluster = config.solanaCluster): string =>
  `https://explorer.solana.com/tx/${sig}${cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`}`;
export const explorerAddr = (a: string, cluster = config.solanaCluster): string =>
  `https://explorer.solana.com/address/${a}${cluster === 'mainnet-beta' ? '' : `?cluster=${cluster}`}`;
