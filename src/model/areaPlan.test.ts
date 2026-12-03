import { describe, it, expect } from "vitest"
import { parseMacroplan } from "./parse"
import { parseAsV3 } from "./legacy.testutil"
import { buildPlan } from "./plan"
import { areaPlan, areasPlan, matchAreas } from "./areaPlan"

const TODAY = "2026-06-17"

const SOURCE = (extra = "") => `title = "Rollout"

[[feature]]
name = "Loose"
start = 2026-05-04
original = 2026-05-11

[[feature]]
name = "Course"
area = "Training"
start = 2026-06-01
original = 2026-06-15

[[feature]]
name = "Coach"
area = "Training"
start = 2026-06-08

[[step]]
feature = "Coach"
name = "A"
weeks = 2

[[step]]
feature = "Coach"
name = "B"
weeks = 2

[[feature]]
name = "Pitch"
area = "Comms"
start = 2026-06-01
original = 2026-06-08

[[milestone]]
name = "Go-live"
week = 2026-07-06
requires = ["Course", "Pitch"]

[[break]]
name = "Offsite"
from = 2026-06-22
to = 2026-06-26
${extra}`

const build = (extra = "") => buildPlan(parseMacroplan(SOURCE(extra)), TODAY)

describe("areaPlan", () => {
  const plan = build()
  const ap = areaPlan(plan, "Training")!

  it("keeps only the Area's rows, Steps included", () =>
    expect(ap.rows.map((r) => r.id)).toEqual(["Course", "Coach", "Coach › A", "Coach › B"]))

  it("narrows Weeks to the rows' span", () => {
    expect(ap.weeks[0]).toBe(ap.rows.map((r) => r.startWeek).sort()[0])
    expect(ap.weeks.at(-1)).toBe([...ap.rows.map((r) => r.barEndWeek), "2026-07-06"].sort().at(-1))
    expect(ap.weeks[0]).toBe("2026-06-01")
  })

  it("has one band covering every row", () =>
    expect(ap.bands).toEqual([{ area: "Training", start: 0, span: 4 }]))

  it("titles the image Plan · Area", () => expect(ap.title).toBe("Rollout · Training"))

  it("filters a shared Milestone to the Area's Features", () => {
    expect(ap.milestones.map((m) => m.name)).toEqual(["Go-live"])
    expect(ap.milestones[0].requires).toEqual(["Course"])
    expect(ap.milestones[0].unmet).toEqual(["Course"])
  })

  it("keeps only the Area's Features on another Area's Milestone", () =>
    expect(areaPlan(plan, "Comms")!.milestones[0].requires).toEqual(["Pitch"]))

  it("drops a Milestone naming none of the Area's Features", () => {
    const p = build(`
[[milestone]]
name = "Pitch only"
week = 2026-06-29
requires = ["Pitch"]
`)
    expect(areaPlan(p, "Training")!.milestones.map((m) => m.name)).toEqual(["Go-live"])
  })

  it("widens the span to a kept Milestone", () => {
    const p = build(`
[[milestone]]
name = "Late"
week = 2026-08-03
requires = ["Course"]
`)
    expect(areaPlan(p, "Training")!.weeks.at(-1)).toBe("2026-08-03")
  })

  it("widens the span back to a kept Milestone before the first start", () => {
    const p = build(`
[[milestone]]
name = "Early"
week = 2026-05-11
requires = ["Course"]
`)
    expect(areaPlan(p, "Training")!.weeks[0]).toBe("2026-05-11")
  })

  it("widens the span to a marker before the row's start", () => {
    const p = buildPlan(
      parseMacroplan(`title = "T"

[[feature]]
name = "Early bird"
area = "Solo"
start = 2026-06-08
original = 2026-06-15
delivered = 2026-05-25
`),
      TODAY,
    )
    expect(areaPlan(p, "Solo")!.weeks[0]).toBe("2026-05-25")
  })

  it("keeps a pre-v4 Milestone that requires a nested item of the Area", () => {
    const p = buildPlan(
      parseAsV3(`title = "T"

[[feature]]
name = "Ops"
area = "Platform"

[[feature]]
name = "Vendor"
parent = "Ops"
start = 2026-06-01
weeks = 1

[[milestone]]
name = "Ready"
week = 2026-06-22
requires = ["Vendor"]
`),
      TODAY,
    )
    expect(areaPlan(p, "Platform")!.milestones.map((m) => m.name)).toEqual(["Ready"])
  })

  it("clips a Break to the span", () => {
    const p = build(`
[[break]]
name = "Early"
from = 2026-05-18
to = 2026-06-05

[[break]]
name = "Outside"
from = 2026-03-02
to = 2026-03-06
`)
    const a = areaPlan(p, "Training")!
    expect(a.breaks.map((b) => b.name).sort()).toEqual(["Early", "Offsite"])
    expect(a.breaks.find((b) => b.name === "Early")!.from).toBe(a.weeks[0])
  })

  it("drops the Now line outside the span", () => {
    const p = buildPlan(
      parseMacroplan(`title = "T"

[[feature]]
name = "Old"
area = "Done"
start = 2026-03-02
original = 2026-03-09
delivered = 2026-03-09
`),
      TODAY,
    )
    const a = areaPlan(p, "Done")!
    expect(a.nowInRange).toBe(false)
    expect(a.weeks.at(-1)).toBe("2026-03-09")
    expect(ap.nowInRange).toBe(true)
  })

  it("returns null for an unknown Area and for the Area-less band", () => {
    expect(areaPlan(plan, "Nope")).toBeNull()
    expect(areaPlan(plan, "")).toBeNull()
    expect(plan.bands[0].area).toBeUndefined()
  })
})

describe("areasPlan", () => {
  const plan = build()

  it("keeps the chosen bands in plan order, renumbered", () => {
    const p = areasPlan(plan, ["Comms", "Training"], "Training, Comms")!
    expect(p.bands).toEqual([
      { area: "Training", start: 0, span: 4 },
      { area: "Comms", start: 4, span: 1 },
    ])
    expect(p.rows.map((r) => r.id)).toEqual(["Course", "Coach", "Coach › A", "Coach › B", "Pitch"])
  })

  it("keeps a Milestone's Features from every chosen Area", () => {
    const p = areasPlan(plan, ["Training", "Comms"], "x")!
    expect(p.milestones[0].requires).toEqual(["Course", "Pitch"])
  })

  it("keeps the Area-less band, unlabelled", () => {
    const p = areasPlan(plan, [null], "No Area")!
    expect(p.bands).toEqual([{ start: 0, span: 1 }])
    expect(p.rows.map((r) => r.id)).toEqual(["Loose"])
    expect(p.weeks[0]).toBe("2026-05-04")
    expect(p.milestones).toEqual([])
  })

  it("spans the union of the chosen Areas' rows", () => {
    const p = areasPlan(plan, [null, "Comms"], "x")!
    expect(p.weeks[0]).toBe("2026-05-04")
    expect(p.weeks.at(-1)).toBe("2026-07-06")
  })

  it("titles it Plan · label", () =>
    expect(areasPlan(plan, ["Comms"], "Comms")!.title).toBe("Rollout · Comms"))

  it("is null when no key names a band", () => expect(areasPlan(plan, ["Nope"], "x")).toBeNull())

  it("leaves areaPlan unchanged", () =>
    expect(areaPlan(plan, "Training")).toEqual(areasPlan(plan, ["Training"], "Training")))
})

describe("matchAreas", () => {
  const plan = build()

  it("matches ignoring case and space, in plan order", () =>
    expect(matchAreas(plan, [" comms ", "TRAINING"])).toEqual(["Training", "Comms"]))

  it("reads an empty name as the Area-less band", () =>
    expect(matchAreas(plan, [""])).toEqual([null]))

  it("drops unknown names and duplicates", () =>
    expect(matchAreas(plan, ["Nope", "Comms", "comms"])).toEqual(["Comms"]))

  it("drops an empty name when every Feature has an Area", () => {
    const p = areasPlan(plan, ["Comms"], "x")!
    expect(matchAreas(p, [""])).toEqual([])
  })
})
