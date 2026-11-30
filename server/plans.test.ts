import { describe, expect, it } from "vitest"
import * as Y from "yjs"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"
import {
  appendUpdate,
  archivePlan,
  compact,
  createPlan,
  listArchive,
  listPlans,
  loadDoc,
  planTitle,
  restorePlan,
} from "./plans.ts"

const ADA: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada", picture: null }
const GRACE: Colleague = { sub: "s2", email: "grace@sezane.com", name: "Grace", picture: null }
const DAY = 24 * 60 * 60 * 1000

describe("plan store", () => {
  it("creates a plan whose doc holds the source", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    expect(plan).toEqual({ id: plan.id, title: "Q3", creatorEmail: ADA.email, mine: true })
    expect(loadDoc(db, plan.id)?.getText("source").toString()).toBe('title = "Q3"\n')
  })

  it("reads the title from the TOML, a broken TOML's title line, or Untitled", () => {
    expect(planTitle('title = "Roadmap"\n[[feature]]\nname = "A"')).toBe("Roadmap")
    expect(planTitle('title = "Broken"\n[[feature\n')).toBe("Broken")
    expect(planTitle("nothing here")).toBe("Untitled")
    expect(planTitle("")).toBe("Untitled")
  })

  it("lists plans oldest first with mine set for the Creator only", () => {
    const db = openDatabase(":memory:")
    const first = createPlan(db, ADA, 'title = "One"', new Date("2026-01-01"))
    const second = createPlan(db, GRACE, 'title = "Two"', new Date("2026-01-02"))
    expect(listPlans(db, ADA.sub).map((p) => [p.id, p.mine])).toEqual([
      [first.id, true],
      [second.id, false],
    ])
  })

  it("lets only the Creator archive and restore", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, "")
    expect(archivePlan(db, plan.id, GRACE.sub)).toBe("forbidden")
    expect(archivePlan(db, "missing", ADA.sub)).toBe("not-found")
    expect(archivePlan(db, plan.id, ADA.sub)).toBe("ok")
    expect(restorePlan(db, plan.id, GRACE.sub)).toBe("forbidden")
    expect(restorePlan(db, "missing", ADA.sub)).toBe("not-found")
    expect(restorePlan(db, plan.id, ADA.sub)).toBe("ok")
    expect(listPlans(db, ADA.sub)).toHaveLength(1)
  })

  it("hides an archived plan from the list and from loadDoc", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, "")
    archivePlan(db, plan.id, ADA.sub)
    expect(listPlans(db, ADA.sub)).toEqual([])
    expect(loadDoc(db, plan.id)).toBeNull()
    expect(loadDoc(db, "missing")).toBeNull()
  })

  it("lists the Creator's archive for 30 days only", () => {
    const db = openDatabase(":memory:")
    const now = new Date("2026-03-01T00:00:00Z")
    const old = createPlan(db, ADA, 'title = "Old"')
    const recent = createPlan(db, ADA, 'title = "Recent"')
    const newest = createPlan(db, ADA, 'title = "Newest"')
    const theirs = createPlan(db, GRACE, 'title = "Theirs"')
    archivePlan(db, old.id, ADA.sub, new Date(now.getTime() - 31 * DAY))
    archivePlan(db, recent.id, ADA.sub, new Date(now.getTime() - 5 * DAY))
    archivePlan(db, newest.id, ADA.sub, new Date(now.getTime() - 1 * DAY))
    archivePlan(db, theirs.id, GRACE.sub, new Date(now.getTime() - 1 * DAY))
    expect(listArchive(db, ADA.sub, now).map((p) => p.title)).toEqual(["Newest", "Recent"])
  })

  it("loads state plus pending updates in order", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, "abc")
    const doc = loadDoc(db, plan.id)!
    const updates: Uint8Array[] = []
    doc.on("update", (u: Uint8Array) => updates.push(u))
    doc.getText("source").insert(3, "d")
    doc.getText("source").insert(4, "e")
    expect(appendUpdate(db, plan.id, updates[0])).toBe(1)
    expect(appendUpdate(db, plan.id, updates[1])).toBe(2)
    expect(loadDoc(db, plan.id)?.getText("source").toString()).toBe("abcde")
  })

  it("compacts updates into state and toml in one go", () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, "")
    const doc = loadDoc(db, plan.id)!
    doc.on("update", (u: Uint8Array) => appendUpdate(db, plan.id, u))
    doc.getText("source").insert(0, 'title = "Renamed"')
    compact(db, plan.id, doc)
    const row = db.prepare("SELECT title, toml FROM plans WHERE id = ?").get(plan.id)
    expect({ ...row }).toEqual({ title: "Renamed", toml: 'title = "Renamed"' })
    expect(db.prepare("SELECT COUNT(*) AS n FROM updates").get()).toEqual({ n: 0 })
    expect(Y.encodeStateAsUpdate(loadDoc(db, plan.id)!)).toEqual(Y.encodeStateAsUpdate(doc))
  })
})
