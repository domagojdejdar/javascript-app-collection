-- How many emails each provider took per UTC day
CREATE TABLE provider_usage (
  provider TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  used_up INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (provider, day)
);

-- Draws whose emails the host started, with the mode at that moment
CREATE TABLE sends (
  draw_id TEXT PRIMARY KEY REFERENCES draws (id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  reply_to TEXT NOT NULL,
  started_at INTEGER NOT NULL
);

CREATE TABLE deliveries (
  assignment_id TEXT PRIMARY KEY REFERENCES assignments (id) ON DELETE CASCADE,
  draw_id TEXT NOT NULL REFERENCES draws (id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  -- The step that is sending it now, so no other step does
  claim TEXT,
  claimed_at INTEGER,
  provider TEXT,
  reason TEXT,
  -- Only in log mode
  message_json TEXT
);
CREATE INDEX deliveries_draw ON deliveries (draw_id, status);

-- Kept after old draws are deleted, so a new version can say it replaces one
CREATE TABLE emailed_versions (
  list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name_key TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (list_id, name_key, version)
);
