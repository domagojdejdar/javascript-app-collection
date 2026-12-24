-- Each list has its own look, which its match emails link to
ALTER TABLE lists ADD COLUMN theme TEXT NOT NULL DEFAULT 'knitted-jumper';
