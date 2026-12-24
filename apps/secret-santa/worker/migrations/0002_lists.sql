CREATE TABLE lists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  draw_name TEXT NOT NULL DEFAULT '',
  current_draw_id TEXT,
  history_limit INTEGER NOT NULL DEFAULT 5,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, name_key)
);

CREATE TABLE people (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  created_at INTEGER NOT NULL,
  UNIQUE (list_id, name_key),
  UNIQUE (list_id, email)
);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (list_id, name_key)
);

CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  person_id TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, person_id)
);
CREATE INDEX group_members_person ON group_members (person_id);

CREATE TABLE draws (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version INTEGER NOT NULL,
  language TEXT NOT NULL,
  groups_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX draws_list ON draws (list_id);

-- A copy of the people at draw time, so later changes do not affect it
CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  draw_id TEXT NOT NULL REFERENCES draws (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  person_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  receiver_person_id TEXT NOT NULL,
  revealed_at INTEGER
);
CREATE INDEX assignments_draw ON assignments (draw_id, position);

-- Kept after old draws are deleted, so a version is never used twice
CREATE TABLE draw_versions (
  list_id TEXT NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  name_key TEXT NOT NULL,
  last_version INTEGER NOT NULL,
  PRIMARY KEY (list_id, name_key)
);
