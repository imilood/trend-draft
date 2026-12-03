// Trend Draft data model on the Serverless SQLite database (no foreign keys: integrity is enforced in lib/store.js).
// Column names are snake_case SQL; lib/ queries use raw SQL against these names.
import { table, integer, text, real, index, uniqueIndex } from 'sdk/db';

export const users = table('users', {
  id: integer('id').primaryKey(), // Telegram user id
  username: text('username'),
  firstName: text('first_name').notNull().default('Player'),
  lang: text('lang'),
  refBy: integer('ref_by'),
  refCode: text('ref_code').notNull().unique(),
  muted: integer('muted').notNull().default(0),
  onboarded: integer('onboarded').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  lastSeen: integer('last_seen').notNull(),
  lastReminderDate: text('last_reminder_date'),
});

export const coins = table('coins', {
  id: text('id').primaryKey(),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  thumb: text('thumb'),
  mcapRank: integer('mcap_rank'),
  price: real('price'),
  change24h: real('change24h'),
  updatedAt: integer('updated_at').notNull(),
});

// Hourly CoinGecko /search/trending snapshots: the scoring source AND a public dataset.
export const snapshots = table('snapshots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ts: integer('ts').notNull(), // unix ms
  day: text('day').notNull(), // UTC date of ts
  source: text('source').notNull(), // public | demo | pro | fixture
  nCoins: integer('n_coins').notNull(),
}, (t) => ({ dayIdx: index('snapshots_day').on(t.day), tsIdx: index('snapshots_ts').on(t.ts) }));

export const snapshotCoins = table('snapshot_coins', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  snapshotId: integer('snapshot_id').notNull(),
  rank: integer('rank').notNull(),
  coinId: text('coin_id').notNull(),
  symbol: text('symbol'),
  name: text('name'),
  mcapRank: integer('mcap_rank'),
  price: real('price'),
  change24h: real('change24h'),
}, (t) => ({
  uq: uniqueIndex('snapshot_coins_uq').on(t.snapshotId, t.rank),
  coinIdx: index('snapshot_coins_coin').on(t.coinId),
}));

// One row per target day (UTC). Open until its cutoff (00:00 UTC of that day).
export const rounds = table('rounds', {
  date: text('date').primaryKey(),
  status: text('status').notNull().default('open'), // open | locked | scored
  lockedAt: integer('locked_at'),
  nEntries: integer('n_entries'),
  merkleRoot: text('merkle_root'),
  commitMemo: text('commit_memo'),
  commitSig: text('commit_sig'),
  commitCluster: text('commit_cluster'),
  commitError: text('commit_error'),
  scoredAt: integer('scored_at'),
  resultsHash: text('results_hash'),
  resultsSig: text('results_sig'),
  nPlayers: integer('n_players'),
});

export const entries = table('entries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  roundDate: text('round_date').notNull(),
  userId: integer('user_id').notNull(),
  nonce: text('nonce').notNull(),
  leaf: text('leaf'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => ({ uq: uniqueIndex('entries_uq').on(t.roundDate, t.userId), byUser: index('entries_user').on(t.userId) }));

export const picks = table('picks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  roundDate: text('round_date').notNull(),
  userId: integer('user_id').notNull(),
  slot: integer('slot').notNull(),
  coinId: text('coin_id').notNull(),
}, (t) => ({ uq: uniqueIndex('picks_uq').on(t.roundDate, t.userId, t.slot), byCoin: index('picks_coin').on(t.roundDate, t.coinId) }));

export const scores = table('scores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  roundDate: text('round_date').notNull(),
  userId: integer('user_id').notNull(),
  total: integer('total').notNull(),
  hits: integer('hits').notNull(),
  streak: integer('streak').notNull(),
  detail: text('detail').notNull(), // JSON RoundScore
}, (t) => ({ uq: uniqueIndex('scores_uq').on(t.roundDate, t.userId), byTotal: index('scores_round_total').on(t.roundDate, t.total) }));

export const bonuses = table('bonuses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  date: text('date').notNull(),
  points: integer('points').notNull(),
  reason: text('reason').notNull(),
  refUser: integer('ref_user'),
}, (t) => ({ uq: uniqueIndex('bonuses_uq').on(t.userId, t.reason, t.refUser) }));

// Channel membership cache (see lib/gate.js).
export const members = table('members', {
  userId: integer('user_id').primaryKey(),
  isMember: integer('is_member').notNull(),
  checkedAt: integer('checked_at').notNull(),
});

export const kv = table('kv', {
  k: text('k').primaryKey(),
  v: text('v'),
});

// Messages waiting to be sent (results, reminders). Drained a few per invocation, because there is no long-running process.
export const outbox = table('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  kind: text('kind').notNull(),
  dedupe: text('dedupe').notNull().unique(),
  body: text('body').notNull(), // JSON { text, buttons? }
  createdAt: integer('created_at').notNull(),
  sentAt: integer('sent_at'),
  tries: integer('tries').notNull().default(0),
}, (t) => ({ pending: index('outbox_pending').on(t.sentAt, t.id) }));
