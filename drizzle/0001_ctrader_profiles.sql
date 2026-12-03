CREATE TABLE ctrader_profiles (
  user_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  credentials TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  refresh_lock INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, profile_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX ctrader_active_profile ON ctrader_profiles(user_id) WHERE active = 1;
