import { parse } from "smol-toml"
import * as Y from "yjs"
import type { Colleague } from "./auth.ts"
import type { Database } from "./db.ts"

export const ARCHIVE_DAYS = 30
export const SNAPSHOT_DAYS = 30
export const COMPACT_AT = 500

const DAY_MS = 24 * 60 * 60 * 1000

export interface PlanSummary {
  id: string
  title: string
  creatorEmail: string
  mine: boolean
}

type Outcome = "ok" | "not-found" | "forbidden"

export function planTitle(source: string): string {
  try {
    const title = (parse(source) as { title?: unknown }).title
    if (typeof title === "string" && title.trim()) return title
  } catch {
    // broken TOML: fall back to the title line
  }
  const line = source.match(/^\s*title\s*=\s*"((?:[^"\\]|\\.)*)"/m)
  return line && line[1].trim() ? line[1] : "Untitled"
}

export function createPlan(
  db: Database,
  colleague: Colleague,
  source: string,
  now = new Date(),
): PlanSummary {
  const id = crypto.randomUUID()
  const doc = new Y.Doc()
  doc.getText("source").insert(0, source)
  const title = planTitle(source)
  db.prepare(
    `INSERT INTO plans (id, title, creator_sub, creator_email, created_at, state, toml)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    title,
    colleague.sub,
    colleague.email,
    now.toISOString(),
    Y.encodeStateAsUpdate(doc),
    source,
  )
  return { id, title, creatorEmail: colleague.email, mine: true }
}

interface PlanRow {
  id: string
  title: string
  creator_sub: string
  creator_email: string
  archived_at: string | null
}

function summary(row: PlanRow, sub: string): PlanSummary {
  return {
    id: row.id,
    title: row.title,
    creatorEmail: row.creator_email,
    mine: row.creator_sub === sub,
  }
}

export function listPlans(db: Database, sub: string): PlanSummary[] {
  const rows = db
    .prepare(
      `SELECT id, title, creator_sub, creator_email, archived_at FROM plans
       WHERE archived_at IS NULL ORDER BY created_at, rowid`,
    )
    .all() as unknown as PlanRow[]
  return rows.map((row) => summary(row, sub))
}

function setArchived(db: Database, id: string, sub: string, archivedAt: string | null): Outcome {
  const row = db.prepare("SELECT creator_sub FROM plans WHERE id = ?").get(id) as
    | { creator_sub: string }
    | undefined
  if (!row) return "not-found"
  if (row.creator_sub !== sub) return "forbidden"
  db.prepare("UPDATE plans SET archived_at = ? WHERE id = ?").run(archivedAt, id)
  return "ok"
}

export function archivePlan(db: Database, id: string, sub: string, now = new Date()): Outcome {
  return setArchived(db, id, sub, now.toISOString())
}

export function restorePlan(db: Database, id: string, sub: string): Outcome {
  return setArchived(db, id, sub, null)
}

export function listArchive(
  db: Database,
  sub: string,
  now = new Date(),
): (PlanSummary & { archivedAt: string })[] {
  const since = new Date(now.getTime() - ARCHIVE_DAYS * DAY_MS).toISOString()
  const rows = db
    .prepare(
      `SELECT id, title, creator_sub, creator_email, archived_at FROM plans
       WHERE creator_sub = ? AND archived_at IS NOT NULL AND archived_at >= ?
       ORDER BY archived_at DESC, rowid DESC`,
    )
    .all(sub, since) as unknown as PlanRow[]
  return rows.map((row) => ({ ...summary(row, sub), archivedAt: row.archived_at as string }))
}

export function loadDoc(db: Database, id: string): Y.Doc | null {
  const row = db.prepare("SELECT state, archived_at FROM plans WHERE id = ?").get(id) as
    | { state: Uint8Array | null; archived_at: string | null }
    | undefined
  if (!row || row.archived_at !== null) return null
  const doc = new Y.Doc()
  if (row.state) Y.applyUpdate(doc, row.state)
  const updates = db
    .prepare("SELECT bytes FROM updates WHERE plan_id = ? ORDER BY seq")
    .all(id) as unknown as { bytes: Uint8Array }[]
  for (const { bytes } of updates) Y.applyUpdate(doc, bytes)
  return doc
}

export function appendUpdate(db: Database, id: string, update: Uint8Array): number {
  db.prepare("INSERT INTO updates (plan_id, bytes) VALUES (?, ?)").run(id, update)
  const row = db.prepare("SELECT COUNT(*) AS n FROM updates WHERE plan_id = ?").get(id) as {
    n: number | bigint
  }
  return Number(row.n)
}

export function compact(db: Database, id: string, doc: Y.Doc): void {
  const toml = doc.getText("source").toString()
  db.exec("BEGIN")
  try {
    db.prepare("UPDATE plans SET state = ?, toml = ?, title = ? WHERE id = ?").run(
      Y.encodeStateAsUpdate(doc),
      toml,
      planTitle(toml),
      id,
    )
    db.prepare("DELETE FROM updates WHERE plan_id = ?").run(id)
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

export function restoreFromSnapshot(
  db: Database,
  id: string,
  day: string,
  now = new Date(),
): { id: string } | "no-snapshot" {
  const row = db
    .prepare(
      `SELECT s.toml, p.creator_sub, p.creator_email FROM snapshots s
       JOIN plans p ON p.id = s.plan_id WHERE s.plan_id = ? AND s.day = ?`,
    )
    .get(id, day) as { toml: string; creator_sub: string; creator_email: string } | undefined
  if (!row) return "no-snapshot"
  const doc = new Y.Doc()
  doc.getText("source").insert(0, row.toml)
  const restoredId = crypto.randomUUID()
  db.prepare(
    `INSERT INTO plans (id, title, creator_sub, creator_email, created_at, state, toml)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    restoredId,
    `${planTitle(row.toml)} (restored ${day})`,
    row.creator_sub,
    row.creator_email,
    now.toISOString(),
    Y.encodeStateAsUpdate(doc),
    row.toml,
  )
  return { id: restoredId }
}
