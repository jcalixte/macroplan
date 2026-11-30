import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"
import { runMaintenance } from "./maintenance.ts"
import { archivePlan, createPlan, loadDoc, restoreFromSnapshot } from "./plans.ts"

const ADA: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada" }
const DAY = 24 * 60 * 60 * 1000
const NOW = new Date("2026-06-30T10:00:00.000Z")

function snapshotDays(db: ReturnType<typeof openDatabase>, id: string): string[] {
  const rows = db
    .prepare("SELECT day FROM snapshots WHERE plan_id = ? ORDER BY day")
    .all(id) as unknown as { day: string }[]
  return rows.map((row) => row.day)
}

describe("maintenance", () => {
  it("snapshots every live plan once per day", () => {
    const db = openDatabase(":memory:")
    const live = createPlan(db, ADA, 'title = "Live"\n')
    const archived = createPlan(db, ADA, 'title = "Gone"\n')
    archivePlan(db, archived.id, ADA.sub, NOW)
    runMaintenance(db, NOW)
    db.prepare("UPDATE plans SET toml = ? WHERE id = ?").run('title = "Live 2"\n', live.id)
    runMaintenance(db, new Date(NOW.getTime() + 60 * 60 * 1000))
    expect(snapshotDays(db, live.id)).toEqual(["2026-06-30"])
    expect(db.prepare("SELECT toml FROM snapshots WHERE plan_id = ?").get(live.id)).toEqual({
      toml: 'title = "Live 2"\n',
    })
    expect(snapshotDays(db, archived.id)).toEqual([])
    runMaintenance(db, new Date(NOW.getTime() + DAY))
    expect(snapshotDays(db, live.id)).toEqual(["2026-06-30", "2026-07-01"])
  })

  it("drops snapshots and archived plans after 30 days", () => {
    const db = openDatabase(":memory:")
    const live = createPlan(db, ADA, 'title = "Live"\n')
    const old = createPlan(db, ADA, 'title = "Old"\n')
    const recent = createPlan(db, ADA, 'title = "Recent"\n')
    archivePlan(db, old.id, ADA.sub, new Date(NOW.getTime() - 31 * DAY))
    archivePlan(db, recent.id, ADA.sub, new Date(NOW.getTime() - 29 * DAY))
    const insert = db.prepare("INSERT INTO snapshots (plan_id, day, toml) VALUES (?, ?, ?)")
    insert.run(live.id, "2026-05-30", "x")
    insert.run(live.id, "2026-06-01", "y")
    insert.run(old.id, "2026-06-01", "z")
    runMaintenance(db, NOW)
    expect(snapshotDays(db, live.id)).toEqual(["2026-06-01", "2026-06-30"])
    const ids = db.prepare("SELECT id FROM plans ORDER BY id").all() as unknown as { id: string }[]
    expect(ids.map((row) => row.id).sort()).toEqual([live.id, recent.id].sort())
    expect(snapshotDays(db, old.id)).toEqual([])
  })

  it("drops expired sessions", () => {
    const db = openDatabase(":memory:")
    const insert = db.prepare(
      "INSERT INTO sessions (id, sub, email, name, expires_at) VALUES (?, 's', 'e', 'n', ?)",
    )
    insert.run("expired", new Date(NOW.getTime() - 1000).toISOString())
    insert.run("valid", new Date(NOW.getTime() + 1000).toISOString())
    runMaintenance(db, NOW)
    const rows = db.prepare("SELECT id FROM sessions").all()
    expect(rows).toEqual([{ id: "valid" }])
  })
})

describe("restoreFromSnapshot", () => {
  it("restores a plan from a snapshot and un-archives it", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Before"\n')
    runMaintenance(db, NOW)
    db.prepare("UPDATE plans SET toml = ?, title = ? WHERE id = ?").run(
      'title = "After"\n',
      "After",
      plan.id,
    )
    db.prepare("INSERT INTO updates (plan_id, bytes) VALUES (?, ?)").run(
      plan.id,
      new Uint8Array([0, 0]),
    )
    archivePlan(db, plan.id, ADA.sub, NOW)
    expect(restoreFromSnapshot(db, plan.id, "2026-06-30")).toBe("ok")
    const row = db.prepare("SELECT title, toml, archived_at FROM plans WHERE id = ?").get(plan.id)
    expect(row).toEqual({ title: "Before", toml: 'title = "Before"\n', archived_at: null })
    expect(db.prepare("SELECT COUNT(*) AS n FROM updates").get()).toEqual({ n: 0 })
    expect(loadDoc(db, plan.id)?.getText("source").toString()).toBe('title = "Before"\n')
  })

  it("reports a missing snapshot", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Plan"\n')
    expect(restoreFromSnapshot(db, plan.id, "2026-06-30")).toBe("no-snapshot")
    expect(restoreFromSnapshot(db, "nope", "2026-06-30")).toBe("no-snapshot")
  })
})

describe("restore CLI", () => {
  it("restores through MACROPLAN_DB and exits 1 without a snapshot", () => {
    const dir = mkdtempSync(join(tmpdir(), "macroplan-restore-"))
    try {
      const path = join(dir, "macroplan.db")
      const db = openDatabase(path)
      const plan = createPlan(db, ADA, 'title = "Before"\n')
      runMaintenance(db, NOW)
      db.prepare("UPDATE plans SET toml = 'x' WHERE id = ?").run(plan.id)
      db.close()
      const run = (day: string) =>
        spawnSync("node", ["server/restore.ts", plan.id, day], {
          env: { ...process.env, MACROPLAN_DB: path },
          encoding: "utf8",
        })
      const ok = run("2026-06-30")
      expect([ok.status, ok.stdout.trim()]).toEqual([0, "restored"])
      const missing = run("2026-01-01")
      expect([missing.status, missing.stdout.trim()]).toEqual([1, "no snapshot"])
      const check = openDatabase(path)
      expect(check.prepare("SELECT toml FROM plans WHERE id = ?").get(plan.id)).toEqual({
        toml: 'title = "Before"\n',
      })
      check.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
