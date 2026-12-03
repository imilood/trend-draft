-- Channel membership cache for the channel gate (lib/gate.js).
CREATE TABLE IF NOT EXISTS "members" ("user_id" INTEGER PRIMARY KEY, "is_member" INTEGER NOT NULL, "checked_at" INTEGER NOT NULL);
