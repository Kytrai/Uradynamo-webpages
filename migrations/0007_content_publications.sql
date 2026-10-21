-- Durable publication state is separate from live booking/session data.
CREATE TABLE content_publications (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  code_sha TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','triggering','building','verifying','published','superseded','retry','quota','failed')),
  created_at INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  started_at INTEGER,
  deployment_url TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX content_publications_due ON content_publications(state,due_at);
CREATE TABLE publication_active (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  sequence INTEGER NOT NULL REFERENCES content_publications(sequence),
  previous_sequence INTEGER REFERENCES content_publications(sequence),
  activated_at INTEGER NOT NULL
);
CREATE TABLE publication_budget (
  month TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0)
);
-- Previously published pages must retain their immutable media objects too.
CREATE TRIGGER publication_media_in_use BEFORE DELETE ON media BEGIN
  SELECT RAISE(ABORT,'MEDIA_IN_USE') WHERE EXISTS(
    SELECT 1 FROM content_publications p,json_tree(p.snapshot_json,'$.entries') j
    WHERE j.type='text' AND j.value='media:'||OLD.id
  );
END;
CREATE TRIGGER publication_video_in_use BEFORE DELETE ON videos BEGIN
  SELECT RAISE(ABORT,'VIDEO_IN_USE') WHERE EXISTS(
    SELECT 1 FROM content_publications p,json_tree(p.snapshot_json,'$.entries') j
    WHERE j.type='text' AND j.value='video:'||OLD.id
  );
END;
