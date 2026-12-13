CREATE TABLE catalog_active (
  id INTEGER PRIMARY KEY CHECK(id=1),
  edition TEXT NOT NULL,
  metadata TEXT NOT NULL,
  activated_at TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE materials ADD COLUMN catalog_edition TEXT;
