CREATE TABLE pepperstone_connections (
  user_id TEXT PRIMARY KEY NOT NULL,
  credentials TEXT NOT NULL,
  refresh_lock INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE pepperstone_consents (
  user_id TEXT PRIMARY KEY NOT NULL,
  nonce TEXT NOT NULL,
  credentials TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
