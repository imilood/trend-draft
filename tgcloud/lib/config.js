// Constants for the Serverless build. Runtime-tunable values live in the `kv` table (see lib/kv.js, endpoint ciConfig).
export const BOT_USERNAME = 'TrendDraftBot';
/** Mini App URL (https://app<app_id>.tgcloud.ai/). `npx tgcloud push` prints it. Can be overridden in kv key "app_url". */
export const APP_URL = '';
export const CHANNEL = '@trenddraft';
export const DRAFT_SIZE = 3;
export const SEASON_START = '2026-12-04'; // UTC date, first day of Season 1
export const SEASON_DAYS = 7;
export const MIN_PLAYERS_CONTRARIAN = 5;
export const REMINDER_HOUR_UTC = 17; // one gentle reminder per day; -1 disables
export const SOLANA_CLUSTER = 'devnet';
export const REFERRAL_POINTS = 30;
export const REFERRAL_CAP = 10;
