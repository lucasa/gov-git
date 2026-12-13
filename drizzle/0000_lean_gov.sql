CREATE TABLE catalog_items (
  id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  parent TEXT, position INTEGER NOT NULL, data TEXT NOT NULL, edition TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE catalog_editions (edition TEXT PRIMARY KEY NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE materials (
  id INTEGER PRIMARY KEY, theme TEXT NOT NULL, format TEXT NOT NULL,
  title TEXT NOT NULL, url TEXT NOT NULL, stance TEXT NOT NULL, UNIQUE(theme,url)
);
--> statement-breakpoint
CREATE TABLE votes (
  material INTEGER NOT NULL REFERENCES materials(id), owner TEXT NOT NULL,
  choice INTEGER NOT NULL CHECK(choice IN (1,-1)), PRIMARY KEY(material,owner)
);
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK(id=1), threshold INTEGER NOT NULL, quorum INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE suggestions (
  id INTEGER PRIMARY KEY, owner TEXT NOT NULL, digest TEXT NOT NULL,
  kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  created TEXT NOT NULL, details TEXT NOT NULL, UNIQUE(owner,digest)
);
--> statement-breakpoint
CREATE INDEX suggestions_owner ON suggestions(owner,id);
--> statement-breakpoint
CREATE TABLE participation (
  owner TEXT NOT NULL, item TEXT NOT NULL, revision INTEGER NOT NULL,
  data TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY(owner,item)
);
