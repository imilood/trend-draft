// SQLite via Node's built-in node:sqlite (Node >= 22.13). One file, zero native deps.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,            -- Telegram user id
  username TEXT, first_name TEXT NOT NULL DEFAULT 'Player', lang TEXT,
  ref_by INTEGER REFERENCES users(id),
  ref_code TEXT UNIQUE NOT NULL,
  muted INTEGER NOT NULL DEFAULT 0,
  onboarded INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  last_reminder_date TEXT
);
CREATE TABLE IF NOT EXISTS coins (
  id TEXT PRIMARY KEY, symbol TEXT NOT NULL, name TEXT NOT NULL, thumb TEXT,
  mcap_rank INTEGER, price REAL, change24h REAL, updated_at INTEGER NOT NULL
);
-- Hourly CoinGecko /search/trending snapshots: the scoring source AND a public dataset.
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,               -- unix ms
  day TEXT NOT NULL,                 -- UTC date of ts
  source TEXT NOT NULL,              -- public | demo | pro | fixture
  n_coins INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_day ON snapshots(day);
CREATE TABLE IF NOT EXISTS snapshot_coins (
  snapshot_id INTEGER NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL, coin_id TEXT NOT NULL, symbol TEXT, name TEXT,
  mcap_rank INTEGER, price REAL, change24h REAL,
  PRIMARY KEY (snapshot_id, rank)
);
CREATE INDEX IF NOT EXISTS snapshot_coins_coin ON snapshot_coins(coin_id);
-- One row per target day (UTC). Open until its cutoff (00:00 UTC of that day).
CREATE TABLE IF NOT EXISTS rounds (
  date TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'open',   -- open | locked | scored
  locked_at INTEGER, n_entries INTEGER,
  merkle_root TEXT, commit_memo TEXT, commit_sig TEXT, commit_cluster TEXT, commit_error TEXT,
  scored_at INTEGER, results_hash TEXT, results_sig TEXT, n_players INTEGER
);
CREATE TABLE IF NOT EXISTS entries (
  round_date TEXT NOT NULL REFERENCES rounds(date),
  user_id INTEGER NOT NULL REFERENCES users(id),
  nonce TEXT NOT NULL,
  leaf TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (round_date, user_id)
);
CREATE TABLE IF NOT EXISTS picks (
  round_date TEXT NOT NULL, user_id INTEGER NOT NULL, slot INTEGER NOT NULL, coin_id TEXT NOT NULL,
  PRIMARY KEY (round_date, user_id, slot),
  FOREIGN KEY (round_date, user_id) REFERENCES entries(round_date, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS picks_coin ON picks(round_date, coin_id);
CREATE TABLE IF NOT EXISTS scores (
  round_date TEXT NOT NULL, user_id INTEGER NOT NULL,
  total INTEGER NOT NULL, hits INTEGER NOT NULL, streak INTEGER NOT NULL,
  detail TEXT NOT NULL,                  -- JSON RoundScore
  PRIMARY KEY (round_date, user_id)
);
CREATE INDEX IF NOT EXISTS scores_round_total ON scores(round_date, total DESC);
CREATE TABLE IF NOT EXISTS bonuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, date TEXT NOT NULL,
  points INTEGER NOT NULL, reason TEXT NOT NULL, ref_user INTEGER,
  UNIQUE (user_id, reason, ref_user)
);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
`);

export const kvGet = (k: string): string | undefined =>
  (db.prepare('SELECT v FROM kv WHERE k=?').get(k) as { v: string } | undefined)?.v;
export const kvSet = (k: string, v: string) =>
  db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v);

/** Run fn in a transaction. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
