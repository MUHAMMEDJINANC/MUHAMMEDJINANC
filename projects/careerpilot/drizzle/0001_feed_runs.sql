CREATE TABLE IF NOT EXISTS feed_runs (
  user_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  last_attempt INTEGER NOT NULL,
  PRIMARY KEY(user_id, source_id)
);
