// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest"
import { nextTick } from "vue"
import { useMacroplan } from "./useMacroplan"
import { SAMPLE_PLAN, sampleHash, RETIRED_SAMPLE_HASHES } from "../data/sample"
import oldSample from "../data/fixtures/sample-2026-06-17.toml?raw"

const LIB_KEY = "macroplan:library"
const LEGACY_KEY = "macroplan:source"

beforeEach(() => localStorage.clear())

describe("useMacroplan — load & migration", () => {
  it("seeds one sample plan when storage is empty, and persists it immediately", () => {
    const m = useMacroplan()
    expect(m.plans.value).toHaveLength(1)
    expect(m.activeId.value).toBe(m.plans.value[0].id)
    expect(m.source.value).toBe(SAMPLE_PLAN)
    expect(localStorage.getItem(LIB_KEY)).toBeTruthy() // survives a reload
  })

  it("migrates a legacy single-source store into a one-plan library and drops the legacy key", () => {
    localStorage.setItem(LEGACY_KEY, SAMPLE_PLAN)
    const m = useMacroplan()
    expect(m.plans.value).toHaveLength(1)
    expect(m.source.value).toBe(SAMPLE_PLAN)
    expect(m.plans.value[0].name).toBe("Q3 — Checkout revamp")
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull()
  })

  it("replaces an untouched copy of an older sample with the current one", () => {
    const lib = (source: string) =>
      JSON.stringify({ version: 1, activeId: "a", plans: [{ id: "a", name: "Old", source }] })
    localStorage.setItem(LIB_KEY, lib(oldSample))
    const m = useMacroplan()
    expect(m.source.value).toBe(SAMPLE_PLAN)
    expect(m.plans.value[0].id).toBe("a")
    expect(m.error.value).toBeNull()

    localStorage.setItem(LIB_KEY, lib(oldSample + "# edited\n"))
    expect(useMacroplan().source.value).toBe(oldSample + "# edited\n")
  })

  it("never lists the current sample as retired", () => {
    expect(RETIRED_SAMPLE_HASHES.has(sampleHash(SAMPLE_PLAN))).toBe(false)
  })

  it("falls back to a fresh sample when the library JSON is corrupt", () => {
    localStorage.setItem(LIB_KEY, "{ not valid json")
    const m = useMacroplan()
    expect(m.plans.value).toHaveLength(1)
    expect(m.source.value).toBe(SAMPLE_PLAN)
  })

  it("falls back to a fresh sample when the stored library shape is malformed", () => {
    // Valid JSON, wrong shape: a plan missing its `source` — would have slipped
    // through the old blind `as Library` cast.
    localStorage.setItem(
      LIB_KEY,
      JSON.stringify({ version: 1, activeId: "x", plans: [{ id: "x", name: "Bad" }] }),
    )
    const m = useMacroplan()
    expect(m.plans.value).toHaveLength(1)
    expect(m.source.value).toBe(SAMPLE_PLAN)
  })

  it("repairs a stale activeId instead of discarding the stored plans", () => {
    localStorage.setItem(
      LIB_KEY,
      JSON.stringify({
        version: 1,
        activeId: "gone",
        plans: [{ id: "x", name: "Kept", source: SAMPLE_PLAN }],
      }),
    )
    const m = useMacroplan()
    expect(m.activeId.value).toBe("x")
    expect(m.plans.value[0].name).toBe("Kept")
  })
})

describe("useMacroplan — active plan binding", () => {
  it("refreshes the cached name when the active source parses to a title, and autosaves", async () => {
    const m = useMacroplan()
    m.source.value = 'title = "Renamed"\n'
    await nextTick()
    expect(m.plans.value[0].name).toBe("Renamed")
    expect(localStorage.getItem(LIB_KEY)).toContain("Renamed")
  })

  it("keeps the last-good name and render when the source is mid-edit/broken", async () => {
    const m = useMacroplan()
    const goodPlan = m.plan.value
    m.source.value = 'title = "Renamed"\n[[feature]]\n' // feature missing name → parse error
    await nextTick()
    expect(m.error.value).toBeTruthy()
    expect(m.plan.value).toBe(goodPlan) // last-good render retained
    expect(m.plans.value[0].name).toBe("Q3 — Checkout revamp") // name unchanged
  })
})

describe("useMacroplan — CRUD", () => {
  it("newPlan appends a blank plan and activates it (the sample only seeds an empty library)", () => {
    const m = useMacroplan()
    const firstId = m.activeId.value
    m.newPlan()
    expect(m.plans.value).toHaveLength(2)
    expect(m.activeId.value).not.toBe(firstId)
    expect(m.source.value).toBe("") // blank page, not a copy of the sample
  })

  it("newPlan opens the source it is given", () => {
    const m = useMacroplan()
    m.newPlan('title = "X"\n')
    expect(m.plans.value).toHaveLength(2)
    expect(m.source.value).toBe('title = "X"\n')
  })

  it("archivePlan removes the active plan and re-points to the preceding one", () => {
    const m = useMacroplan()
    m.newPlan() // 2 plans; second is active
    const [first, second] = m.plans.value
    m.archivePlan(second.id)
    expect(m.plans.value).toHaveLength(1)
    expect(m.activeId.value).toBe(first.id)
  })

  it("archiving the last plan re-seeds a fresh sample (never empty)", () => {
    const m = useMacroplan()
    m.archivePlan(m.activeId.value)
    expect(m.plans.value).toHaveLength(1)
    expect(m.source.value).toBe(SAMPLE_PLAN)
  })

  it("keeps the archived plan restorable, and restores it in place with its fold state", () => {
    const m = useMacroplan()
    m.newPlan()
    m.newPlan() // 3 plans; third is active
    const [a, b, c] = m.plans.value
    m.selectPlan(b.id)
    m.toggleExpanded("Parent")
    m.archivePlan(b.id)
    expect(m.plans.value.map((p) => p.id)).toEqual([a.id, c.id])
    expect(m.archived.value).toEqual({ id: b.id, name: b.name })

    m.restorePlan()
    expect(m.plans.value.map((p) => p.id)).toEqual([a.id, b.id, c.id])
    expect(m.activeId.value).toBe(b.id) // it was open, so it reopens
    expect(m.expanded.value.has("Parent")).toBe(true)
    expect(m.archived.value).toBeNull()
  })

  it("archiving a plan that isn't open leaves the open one alone, before and after undo", () => {
    const m = useMacroplan()
    m.newPlan()
    const [a, b] = m.plans.value // b is active
    m.archivePlan(a.id)
    expect(m.activeId.value).toBe(b.id)
    m.restorePlan()
    expect(m.activeId.value).toBe(b.id)
    expect(m.plans.value.map((p) => p.id)).toEqual([a.id, b.id])
  })

  it("keeps the Archive across a reload", async () => {
    const m = useMacroplan()
    m.newPlan()
    const gone = m.plans.value[1]
    m.archivePlan(gone.id)
    await nextTick() // autosave
    const again = useMacroplan()
    expect(again.archived.value?.id).toBe(gone.id)
    again.restorePlan()
    expect(again.plans.value.map((p) => p.id)).toContain(gone.id)
  })

  it("holds one plan: archiving another deletes the first for good, and says which", async () => {
    const m = useMacroplan()
    m.newPlan()
    m.newPlan()
    const [, b, c] = m.plans.value
    expect(await m.archivePlan(b.id)).toBeNull()
    expect(await m.archivePlan(c.id)).toBe(b.name)
    expect(m.archived.value?.id).toBe(c.id)
    m.restorePlan()
    expect(m.plans.value.map((p) => p.id)).not.toContain(b.id)
  })

  it("restoring the last plan drops the untouched sample it re-seeded", () => {
    const m = useMacroplan()
    m.newPlan()
    m.archivePlan(m.plans.value[0].id)
    const only = m.plans.value[0]
    m.source.value = 'title = "Mine"'
    m.archivePlan(only.id) // last plan → sample re-seeded
    m.restorePlan()
    expect(m.plans.value.map((p) => p.id)).toEqual([only.id])
    expect(m.activeId.value).toBe(only.id)
  })

  it("switching to a broken plan shows its own empty state, not the previous render", async () => {
    const m = useMacroplan()
    const aId = m.activeId.value
    m.newPlan()
    const bId = m.activeId.value
    m.source.value = 'title = "B"\n[[feature]]\n' // B broken
    await nextTick()
    m.selectPlan(aId)
    await nextTick()
    expect(m.plan.value).toBeTruthy() // A renders
    m.selectPlan(bId)
    await nextTick()
    expect(m.error.value).toBeTruthy() // B's parse error surfaces
    expect(m.plan.value).toBeNull() // no stale A render leaks through
  })
})

describe("useMacroplan — fold state (F11)", () => {
  it("starts with every parent folded", () => {
    expect(useMacroplan().expanded.value.size).toBe(0)
  })

  it("toggles a parent open and closed, per plan, and survives a reload", async () => {
    const m = useMacroplan()
    m.toggleExpanded("Payments")
    expect(m.expanded.value.has("Payments")).toBe(true)
    await nextTick()
    expect(useMacroplan().expanded.value.has("Payments")).toBe(true) // reloaded from storage

    m.newPlan()
    expect(m.expanded.value.size).toBe(0) // another plan keeps its own fold state

    m.selectPlan(m.plans.value[0].id)
    m.toggleExpanded("Payments")
    expect(m.expanded.value.has("Payments")).toBe(false)
  })

  it("never writes fold state into the plan's source", () => {
    const m = useMacroplan()
    const before = m.source.value
    m.toggleExpanded("Payments")
    expect(m.source.value).toBe(before)
  })
})

describe("useMacroplan — tutorial", () => {
  it("appends the six lessons after the existing plans and opens the first", () => {
    const m = useMacroplan()
    const before = m.plans.value.map((p) => p.id)
    m.startTutorial("2026-11-27")
    expect(m.plans.value).toHaveLength(7)
    expect(m.plans.value.slice(0, 1).map((p) => p.id)).toEqual(before)
    expect(m.plans.value[1].name).toBe("Tutorial 1 · One feature")
    expect(m.activeId.value).toBe(m.plans.value[1].id)
    expect(m.error.value).toBeNull()
  })

  it("adds a fresh set on a second run instead of replacing the first", () => {
    const m = useMacroplan()
    m.startTutorial("2026-11-27")
    m.startTutorial("2026-11-27")
    expect(m.plans.value).toHaveLength(13)
  })
})

describe("useMacroplan — openSource", () => {
  const SRC = 'title = "Linked"\n'

  it("adds the source as a new plan and makes it active", () => {
    const m = useMacroplan()
    m.openSource!(SRC)
    expect(m.plans.value).toHaveLength(2)
    expect(m.source.value).toBe(SRC)
    expect(m.plans.value.find((p) => p.id === m.activeId.value)!.name).toBe("Linked")
  })

  it("switches to an identical plan instead of copying it", () => {
    const m = useMacroplan()
    m.openSource!(SRC)
    const id = m.activeId.value
    m.newPlan()
    m.openSource!(SRC)
    expect(m.plans.value).toHaveLength(3) // sample, Linked, blank: no second Linked
    expect(m.activeId.value).toBe(id)
  })

  it("persists the opened plan at once", async () => {
    useMacroplan().openSource!(SRC)
    await nextTick()
    expect(localStorage.getItem(LIB_KEY)).toContain("Linked")
  })
})
