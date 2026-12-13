CREATE TABLE github_catalog (
  id INTEGER PRIMARY KEY CHECK(id=1),
  repository_id TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  run_number INTEGER NOT NULL CHECK(run_number>0),
  edition TEXT NOT NULL,
  synchronized_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE github_files (
  name TEXT PRIMARY KEY NOT NULL,
  bytes BLOB NOT NULL,
  sha256 TEXT NOT NULL
);
