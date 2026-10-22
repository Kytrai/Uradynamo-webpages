-- Resume artifact verification in bounded CPU slices; no booking data changes.
CREATE TABLE publication_verifications (
  publication_id TEXT PRIMARY KEY REFERENCES content_publications(id) ON DELETE CASCADE,
  deployment_url TEXT NOT NULL,
  manifest_json TEXT NOT NULL CHECK(json_valid(manifest_json)),
  next_file INTEGER NOT NULL DEFAULT 0 CHECK(next_file BETWEEN 0 AND 22)
);
