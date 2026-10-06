CREATE TABLE videos (
  id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE, filename TEXT NOT NULL, content_type TEXT NOT NULL,
  expected_size INTEGER NOT NULL CHECK(expected_size BETWEEN 1 AND 52428800),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready')),
  width INTEGER, height INTEGER, duration_seconds REAL, created_at INTEGER NOT NULL
);
CREATE TRIGGER video_in_use BEFORE DELETE ON videos BEGIN
  SELECT CASE WHEN EXISTS(SELECT 1 FROM content_entries c, json_tree(c.draft) j WHERE j.type = 'text' AND j.value = 'video:' || OLD.id)
    OR EXISTS(SELECT 1 FROM content_entries c, json_tree(c.published_value) j WHERE j.type = 'text' AND j.value = 'video:' || OLD.id)
    THEN RAISE(ABORT, 'VIDEO_IN_USE') END;
END;
