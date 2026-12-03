-- Concurrent contests: round keys are text ('YYYY-MM-DD' for daily, '<1h|4h|7d>:YYYY-MM-DDTHH:mm' otherwise), so the tables are unchanged.
-- Snapshots are now looked up by time window, so index them by ts.
CREATE INDEX IF NOT EXISTS "snapshots_ts" ON "snapshots" ("ts");
