-- What Owners decided about each spam engine. The packages are files in the data directory.
CREATE TABLE spam_engines (
    identifier TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    default_rules INTEGER NOT NULL CHECK (default_rules IN (0, 1)),
    release TEXT
);
