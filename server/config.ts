// All configuration comes from environment variables (see .env.example).
// Nothing secret is ever logged.
import fs from 'node:fs';
import path from 'node:path';

// Minimal .env loader (no extra dependency). Real env vars win over the file.
function loadDotEnv(file = path.resolve(process.cwd(), '.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadDotEnv();

const env = process.env;
const int = (k: string, d: number) => (env[k] && !Number.isNaN(Number(env[k])) ? Number(env[k]) : d);

export const config = {
  port: int('PORT', 8787),
  /** Public https URL of the deployed app (needed by Telegram for the Mini App button). */
  publicUrl: (env.PUBLIC_URL ?? '').replace(/\/$/, ''),
  botToken: env.BOT_TOKEN ?? '',
  botUsername: env.BOT_USERNAME ?? '', // without @
  miniAppShortName: env.MINIAPP_SHORT_NAME ?? '', // BotFather "Main Mini App" or short name, for t.me/bot/app?startapp= links
  dbPath: env.DB_PATH ?? path.resolve(process.cwd(), 'data/trenddraft.sqlite'),

  // CoinGecko. Free public API works without a key (rate limited). Demo key and Pro/Analyst key are supported.
  cgPlan: (env.COINGECKO_PLAN ?? (env.COINGECKO_API_KEY ? 'demo' : 'public')) as 'public' | 'demo' | 'pro',
  cgKey: env.COINGECKO_API_KEY ?? '',
  cgOffline: env.COINGECKO_OFFLINE === '1', // use bundled fixtures (tests / offline demo)

  // Solana memo commitments. Devnet now, set SOLANA_CLUSTER=mainnet-beta later.
  solanaCluster: (env.SOLANA_CLUSTER ?? 'devnet') as 'devnet' | 'mainnet-beta' | 'testnet' | 'localnet',
  solanaRpc: env.SOLANA_RPC_URL ?? '',
  solanaKeypairPath: env.SOLANA_KEYPAIR_PATH ?? path.resolve(process.cwd(), 'data/committer-keypair.json'),
  solanaSecret: env.SOLANA_SECRET_KEY ?? '', // JSON array or base58; alternative to the file
  solanaDisabled: env.SOLANA_DISABLED === '1',

  // Game
  draftSize: 3,
  seasonStart: env.SEASON_START ?? '2026-12-04', // UTC date, first day of Season 1
  seasonDays: int('SEASON_DAYS', 7),
  minPlayersForContrarian: int('MIN_PLAYERS_CONTRARIAN', 5),
  reminderHourUtc: int('REMINDER_HOUR_UTC', 17), // one gentle reminder per day, 0 to disable by -1
  snapshotMinute: int('SNAPSHOT_MINUTE', 2), // hourly trending snapshot at HH:02 UTC

  // Dev / test helpers (never enable in production)
  devAuth: env.DEV_AUTH === '1',
  adminToken: env.ADMIN_TOKEN ?? '',
};

export const isProd = env.NODE_ENV === 'production';
