import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"

export type Database = DatabaseSync

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  picture TEXT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  creator_sub TEXT NOT NULL,
  creator_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT NULL,
  state BLOB NULL,
  toml TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS updates (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  bytes BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  toml TEXT NOT NULL,
  PRIMARY KEY (plan_id, day)
);
CREATE TABLE IF NOT EXISTS preferences (
  sub TEXT PRIMARY KEY,
  locale TEXT NULL
);
`

export function openDatabase(path: string): Database {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec("PRAGMA journal_mode = WAL")
  db.exec("PRAGMA busy_timeout = 5000")
  db.exec("PRAGMA foreign_keys = ON")
  db.exec(SCHEMA)
  migrate(db)
  return db
}

/** Columns added after a table was first created: CREATE IF NOT EXISTS skips them. */
function migrate(db: Database): void {
  const columns = db.prepare("PRAGMA table_info(sessions)").all() as { name: string }[]
  if (!columns.some((c) => c.name === "picture"))
    db.exec("ALTER TABLE sessions ADD COLUMN picture TEXT NULL")
}
