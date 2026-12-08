/**
 * Everything lives in one SQLite file. Foreign keys are enforced, so deletes
 * cascade through routes, posts and deliveries.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS channels (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id     TEXT    NOT NULL UNIQUE,
  title       TEXT,
  username    TEXT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sources (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  kind             TEXT    NOT NULL,
  url              TEXT    NOT NULL,
  external_id      TEXT    NOT NULL,
  title            TEXT,
  enabled          INTEGER NOT NULL DEFAULT 1,
  interval_minutes INTEGER NOT NULL DEFAULT 15,
  cursor           TEXT,
  last_polled_at   TEXT,
  last_error       TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (kind, external_id)
);

CREATE TABLE IF NOT EXISTS routes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id    INTEGER NOT NULL REFERENCES sources (id) ON DELETE CASCADE,
  channel_id   INTEGER NOT NULL REFERENCES channels (id) ON DELETE CASCADE,
  enabled      INTEGER NOT NULL DEFAULT 1,
  filters      TEXT    NOT NULL DEFAULT '{}',
  replacements TEXT    NOT NULL DEFAULT '[]',
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (source_id, channel_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id    INTEGER NOT NULL REFERENCES sources (id) ON DELETE CASCADE,
  external_id  TEXT    NOT NULL,
  url          TEXT,
  title        TEXT,
  text         TEXT,
  media        TEXT    NOT NULL DEFAULT '[]',
  published_at TEXT,
  fetched_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (source_id, external_id)
);

CREATE TABLE IF NOT EXISTS deliveries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  route_id   INTEGER NOT NULL REFERENCES routes (id) ON DELETE CASCADE,
  status     TEXT    NOT NULL,
  reason     TEXT,
  message_id INTEGER,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sources_due ON sources (enabled, last_polled_at);
CREATE INDEX IF NOT EXISTS idx_posts_source ON posts (source_id, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_route ON deliveries (route_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_post ON deliveries (post_id);
`
