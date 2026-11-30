import type { Database } from "./db.ts"
import { ARCHIVE_DAYS, SNAPSHOT_DAYS } from "./plans.ts"

const DAY_MS = 24 * 60 * 60 * 1000

export function runMaintenance(db: Database, now = new Date()): void {
  const day = now.toISOString().slice(0, 10)
  const snapshotCutoff = new Date(now.getTime() - SNAPSHOT_DAYS * DAY_MS).toISOString().slice(0, 10)
  const archiveCutoff = new Date(now.getTime() - ARCHIVE_DAYS * DAY_MS).toISOString()
  db.exec("BEGIN")
  try {
    db.prepare(
      `INSERT INTO snapshots (plan_id, day, toml)
       SELECT id, ?, toml FROM plans WHERE archived_at IS NULL
       ON CONFLICT (plan_id, day) DO UPDATE SET toml = excluded.toml`,
    ).run(day)
    db.prepare("DELETE FROM snapshots WHERE day < ?").run(snapshotCutoff)
    db.prepare("DELETE FROM plans WHERE archived_at IS NOT NULL AND archived_at < ?").run(
      archiveCutoff,
    )
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString())
    db.exec("COMMIT")
  } catch (error) {
    try {
      db.exec("ROLLBACK")
    } catch {
      // keep the original error
    }
    throw error
  }
}
