import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"
import { runMaintenance } from "./maintenance.ts"
import { archivePlan, createPlan, listPlans, loadDoc, restoreFromSnapshot } from "./plans.ts"

const ADA: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada", picture: null }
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
  it("restores a snapshot as a new plan and leaves the original untouched", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Before"\n')
    runMaintenance(db, NOW)
    db.prepare("UPDATE plans SET toml = ?, title = ? WHERE id = ?").run(
      'title = "After"\n',
      "After",
      plan.id,
    )
    const restored = restoreFromSnapshot(db, plan.id, "2026-06-30")
    if (restored === "no-snapshot") throw new Error("expected a restore")
    expect(restored.id).not.toBe(plan.id)
    expect(listPlans(db, ADA.sub).map((p) => [p.id, p.title, p.mine])).toEqual([
      [plan.id, "After", true],
      [restored.id, "Before (restored 2026-06-30)", true],
    ])
    expect(loadDoc(db, restored.id)?.getText("source").toString()).toBe('title = "Before"\n')
    expect(loadDoc(db, plan.id)?.getText("source").toString()).toBe('title = "Before"\n')
    expect(db.prepare("SELECT toml FROM plans WHERE id = ?").get(plan.id)).toEqual({
      toml: 'title = "After"\n',
    })
  })

  it("restores an archived plan's snapshot for the same Creator", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Gone"\n')
    runMaintenance(db, NOW)
    archivePlan(db, plan.id, ADA.sub, NOW)
    const restored = restoreFromSnapshot(db, plan.id, "2026-06-30")
    if (restored === "no-snapshot") throw new Error("expected a restore")
    expect(listPlans(db, ADA.sub).map((p) => p.id)).toEqual([restored.id])
  })

  it("reports a missing snapshot", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Plan"\n')
    expect(restoreFromSnapshot(db, plan.id, "2026-06-30")).toBe("no-snapshot")
    expect(restoreFromSnapshot(db, "nope", "2026-06-30")).toBe("no-snapshot")
  })
})

describe("restore CLI", () => {
  it("restores through MACROPLAN_DB, exits 1 without a snapshot and 2 without a database", () => {
    const dir = mkdtempSync(join(tmpdir(), "macroplan-restore-"))
    try {
      const path = join(dir, "macroplan.db")
      const db = openDatabase(path)
      const plan = createPlan(db, ADA, 'title = "Before"\n')
      runMaintenance(db, NOW)
      db.close()
      const run = (day: string, dbPath = path) =>
        spawnSync("node", ["server/restore.ts", plan.id, day], {
          env: { ...process.env, MACROPLAN_DB: dbPath },
          encoding: "utf8",
        })
      const ok = run("2026-06-30")
      expect(ok.status).toBe(0)
      expect(ok.stdout.trim()).toMatch(/^restored as [0-9a-f-]{36}$/)
      const missing = run("2026-01-01")
      expect([missing.status, missing.stdout.trim()]).toEqual([1, "no snapshot"])
      const absent = join(dir, "absent.db")
      expect(run("2026-06-30", absent).status).toBe(2)
      expect(existsSync(absent)).toBe(false)
      const check = openDatabase(path)
      expect(check.prepare("SELECT COUNT(*) AS n FROM plans").get()).toEqual({ n: 2 })
      check.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
