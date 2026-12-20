CREATE TABLE IF NOT EXISTS discovery_locks (
  user_id TEXT PRIMARY KEY NOT NULL,
  last_attempt INTEGER NOT NULL
);
