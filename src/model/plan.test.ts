import { describe, it, expect } from "vitest"
import exampleToml from "../../docs/macroplan.example.toml?raw"
import { PlanParseError, FORMAT_VERSION, parseMacroplan } from "./parse"
import { parseAsV3 } from "./legacy.testutil"
import { buildPlan, tallyPlan } from "./plan"
import { mondayOf, weekRange } from "./week"
import type { FeatureRow } from "./types"
import { SAMPLE_PLAN } from "../data/sample"

const TODAY = "2026-06-17" // a Wednesday → week of Mon 2026-06-15

function rowOf(source: string, name: string): FeatureRow {
  const plan = buildPlan(parseAsV3(source), TODAY)
  const row = plan.rows.find((r) => r.name === name)
  if (!row) throw new Error(`no row ${name}`)
  return row
}

describe("week math", () => {
  it("snaps any day to its Monday", () => {
    expect(mondayOf("2026-06-17")).toBe("2026-06-15") // Wed → Mon
    expect(mondayOf("2026-06-15")).toBe("2026-06-15") // Mon → Mon
    expect(mondayOf("2026-06-21")).toBe("2026-06-15") // Sun → that week's Mon
    expect(mondayOf("2026-06-01")).toBe("2026-06-01") // Mon
  })

  it("builds an inclusive contiguous Monday range", () => {
    expect(weekRange("2026-06-01", "2026-06-22")).toEqual([
      "2026-06-01",
      "2026-06-08",
      "2026-06-15",
      "2026-06-22",
    ])
  })
})

describe("F2 — on-time / late classification (ADR-0001)", () => {
  const base = (extra: string) =>
    `[[feature]]\nname = "X"\nstart = 2026-06-01\noriginal = 2026-06-15\n${extra}\n`

  it("delivered on the Original Estimate week → ◉, no ◯, onTime true", () => {
    const r = rowOf(base("delivered = 2026-06-15"), "X")
    expect(r.onTime).toBe(true)
    expect(r.markers.map((m) => m.kind)).toEqual(["delivered-on-time"])
    expect(r.markers[0].week).toBe("2026-06-15")
  })

  it("delivered earlier than the Original Estimate → still on-time ◉, bar ends at delivery", () => {
    const r = rowOf(base("delivered = 2026-06-08"), "X")
    expect(r.onTime).toBe(true)
    expect(r.markers.map((m) => m.kind)).toEqual(["delivered-on-time"])
    expect(r.markers[0].week).toBe("2026-06-08")
    expect(r.barEndWeek).toBe("2026-06-08") // no ◯ dangling in the future
  })

  it("delivered after the Original Estimate → ▲ late, ◯ baseline preserved", () => {
    const r = rowOf(base("delivered = 2026-06-29"), "X")
    expect(r.onTime).toBe(false)
    const kinds = r.markers.map((m) => `${m.kind}@${m.week}`).sort()
    expect(kinds).toEqual(["delivered-late@2026-06-29", "original@2026-06-15"])
    expect(r.barEndWeek).toBe("2026-06-29")
  })

  it("late delivery with multiple slips keeps ◯ + every △ + ▲ (judged vs original, not re-estimate)", () => {
    const r = rowOf(base("reestimates = [2026-06-29, 2026-07-13]\ndelivered = 2026-07-20"), "X")
    expect(r.onTime).toBe(false) // 07-20 > original 06-15, regardless of the 07-13 re-estimate
    expect(r.slipCount).toBe(2)
    const byKind = r.markers.reduce<Record<string, string[]>>((acc, m) => {
      ;(acc[m.kind] ??= []).push(m.week)
      return acc
    }, {})
    expect(byKind.original).toEqual(["2026-06-15"])
    expect(byKind.reestimate?.sort()).toEqual(["2026-06-29", "2026-07-13"])
    expect(byKind["delivered-late"]).toEqual(["2026-07-20"])
  })

  it("in-flight (undelivered) → ◯ only, onTime null, bar ends at the furthest estimate", () => {
    const r = rowOf(base('reestimates = [2026-06-29]\nstatus = "off-track"'), "X")
    expect(r.onTime).toBeNull()
    expect(r.delivered).toBe(false)
    expect(r.status).toBe("off-track")
    expect(r.barEndWeek).toBe("2026-06-29") // furthest open estimate
    expect(r.markers.some((m) => m.kind === "original")).toBe(true)
  })
})

describe("bar extent relative to now", () => {
  const feat = (extra: string) =>
    `[[feature]]\nname = "X"\nstart = 2026-06-01\noriginal = 2026-06-08\n${extra}\n`

  it("extends an overdue undelivered bar to the now week, keeping ◯ at the estimate", () => {
    // original 2026-06-08 is before now (week of 2026-06-15) and undelivered → overdue
    const r = rowOf(feat('status = "off-track"'), "X")
    expect(r.delivered).toBe(false)
    expect(r.barEndWeek).toBe("2026-06-15") // runs up to now, past the 06-08 estimate
    expect(r.markers.find((m) => m.kind === "original")?.week).toBe("2026-06-08")
  })

  it("does not extend a delivered bar past its delivery, even when now is later", () => {
    const r = rowOf(feat("delivered = 2026-06-08"), "X")
    expect(r.barEndWeek).toBe("2026-06-08") // ends at delivery, not at the now week
  })

  it("ends an on-track undelivered bar at the future estimate (no extension back to now)", () => {
    const r = rowOf('[[feature]]\nname="X"\nstart=2026-06-22\noriginal=2026-07-06\n', "X")
    expect(r.barEndWeek).toBe("2026-07-06")
  })
})

describe("plan derivation", () => {
  it("derives a contiguous week range and places the now line", () => {
    const plan = buildPlan(parseAsV3(SAMPLE_PLAN), TODAY)
    expect(plan.weeks[0]).toBe("2026-05-25") // authored span start (lead-in before earliest Feature)
    expect(plan.weeks.at(-1)).toBe("2026-08-03") // authored span end (trailing past last marker)
    // contiguous, weekly
    expect(plan.weeks).toContain("2026-06-29")
    expect(plan.nowWeek).toBe("2026-06-15")
    expect(plan.nowInRange).toBe(true)
  })

  it("flags a Milestone’s unmet required Features (undelivered or delivered after the milestone)", () => {
    const plan = buildPlan(parseAsV3(SAMPLE_PLAN), TODAY)
    const mvp = plan.milestones.find((m) => m.name === "MVP go-live")!
    expect(mvp.week).toBe("2026-07-06")
    // Auth delivered 06-15 (met); Payments delivered 07-20 > 07-06 (unmet); Dashboard undelivered (unmet)
    expect(mvp.unmet.sort()).toEqual(["Dashboard", "Payments"])
  })
})

describe("authored plan span (start / end)", () => {
  const body =
    '[[feature]]\nname="X"\nstart=2026-06-08\noriginal=2026-06-15\ndelivered=2026-06-15\n'

  it("extends the range earlier to `start` and later to `end`", () => {
    const plan = buildPlan(parseAsV3(`start = 2026-06-01\nend = 2026-06-29\n${body}`), TODAY)
    expect(plan.weeks).toEqual(weekRange("2026-06-01", "2026-06-29"))
    expect(plan.weeks[0]).toBe("2026-06-01") // before the earliest Feature week (06-08)
    expect(plan.weeks.at(-1)).toBe("2026-06-29") // after the last marker (06-15)
  })

  it("snaps authored bounds to their Monday", () => {
    const plan = buildPlan(parseAsV3(`start = 2026-06-03\nend = 2026-06-24\n${body}`), TODAY)
    expect(plan.weeks[0]).toBe("2026-06-01") // Wed 06-03 → Mon 06-01
    expect(plan.weeks.at(-1)).toBe("2026-06-22") // Wed 06-24 → Mon 06-22
  })

  it("only extends — a marker outside the authored bounds is never clipped", () => {
    // end 06-08 is before the Feature's 06-15 delivery → the range still includes it
    const plan = buildPlan(parseAsV3(`start = 2026-06-08\nend = 2026-06-08\n${body}`), TODAY)
    expect(plan.weeks[0]).toBe("2026-06-08")
    expect(plan.weeks.at(-1)).toBe("2026-06-15")
  })

  it("renders an empty plan across the authored bounds when there are no Features", () => {
    const plan = buildPlan(parseAsV3("start = 2026-06-01\nend = 2026-06-22\n"), TODAY)
    expect(plan.rows).toHaveLength(0)
    expect(plan.weeks).toEqual(weekRange("2026-06-01", "2026-06-22"))
  })

  it("rejects a non-date span bound", () => {
    expect(() => parseAsV3("start = 123\n")).toThrow(/start/)
  })

  it("rejects `end` before `start`", () => {
    expect(() => parseAsV3("start = 2026-11-30\nend = 2026-03-01\n")).toThrow(
      /plan: `end` is before `start`/,
    )
  })

  it("accepts `start` and `end` in the same week", () => {
    const plan = buildPlan(parseAsV3("start = 2026-06-03\nend = 2026-06-01\n"), TODAY)
    expect(plan.weeks).toEqual(["2026-06-01"])
  })
})

describe("parse validation", () => {
  it("rejects a feature missing its Original Estimate", () => {
    expect(() => parseAsV3('[[feature]]\nname = "A"\nstart = 2026-06-01\n')).toThrow(PlanParseError)
  })

  it("rejects an invalid status", () => {
    expect(() =>
      parseAsV3('[[feature]]\nname="A"\nstart=2026-06-01\noriginal=2026-06-08\nstatus="blue"\n'),
    ).toThrow(/status/)
  })

  it("parses the bundled sample without error", () => {
    const raw = parseAsV3(SAMPLE_PLAN)
    expect(raw.features).toHaveLength(5)
    expect(raw.milestones).toHaveLength(3)
  })
})

describe("format version (macroplan_version)", () => {
  const feature = '[[feature]]\nname = "A"\nstart = 2026-06-01\noriginal = 2026-06-08\n'

  it("accepts an explicit current version", () => {
    expect(() => parseAsV3(`macroplan_version = 1\n${feature}`)).not.toThrow()
  })

  it("accepts an absent version (defaults to current, v5)", () => {
    const raw = parseMacroplan(
      feature +
        '[[feature]]\nname = "B"\nstart = 2026-06-01\n[[step]]\nfeature = "B"\nname = "S"\nweeks = 1\n',
    )
    expect(raw.version).toBeUndefined()
    expect(FORMAT_VERSION).toBe(5)
    expect(raw.features.map((f) => f.kind)).toEqual(["feature", "feature", "step"])
  })

  it("rejects a future/unsupported version rather than mis-rendering it", () => {
    expect(() => parseAsV3(`macroplan_version = 6\n${feature}`)).toThrow(/unsupported/)
  })

  it("rejects a non-integer version", () => {
    expect(() => parseAsV3(`macroplan_version = 1.5\n${feature}`)).toThrow(/macroplan_version/)
  })
})

describe("feature-name uniqueness", () => {
  it("rejects duplicate feature names (they are the milestone join key)", () => {
    const dup =
      '[[feature]]\nname = "A"\nstart = 2026-06-01\noriginal = 2026-06-08\n' +
      '[[feature]]\nname = "A"\nstart = 2026-06-01\noriginal = 2026-06-15\n'
    expect(() => parseAsV3(dup)).toThrow(/duplicate/)
    expect(() => parseAsV3(dup)).toThrow(PlanParseError)
  })
})

describe("reference example (docs/macroplan.example.toml)", () => {
  it("conforms to the format the parser implements", () => {
    const raw = parseAsV3(exampleToml)
    expect(raw.title).toBe("Q3 — Checkout revamp")
    expect(raw.features).toHaveLength(13)
    expect(raw.milestones).toHaveLength(3)
  })

  it("bands the reference plan: ungrouped first, then Areas by first appearance", () => {
    const plan = buildPlan(parseAsV3(exampleToml), TODAY)
    expect(plan.rows.map((r) => r.name)).toEqual([
      "Notifications", // no `area` → leading unlabelled band
      "Auth",
      "Payments", // Platform
      "Dashboard",
      "Search", // Product — "product" in the file, merged case-insensitively
      "Checkout flow", // Product, followed by its Steps
      "Vendor contract",
      "Integration",
      "Security review",
      "Load testing",
      "Rollout",
      "Pilot",
      "General availability",
    ])
    expect(plan.bands).toEqual([
      { area: undefined, start: 0, span: 1 },
      { area: "Platform", start: 1, span: 2 },
      { area: "Product", start: 3, span: 10 },
    ])
  })

  it("derives the reference chain: Forecast after the unmoved ◯, △ from the real start", () => {
    const plan = buildPlan(parseAsV3(exampleToml), TODAY)
    const at = (name: string) =>
      plan.rows
        .find((r) => r.name === name)!
        .markers.map((m) => `${m.kind}@${m.week}`)
        .sort()
    expect(at("Integration")).toEqual(["forecast@2026-07-06", "original@2026-06-29"])
    // Security review: starts with Integration, so Vendor contract's late delivery pushes it too.
    expect(at("Security review")).toEqual(["forecast@2026-06-29", "original@2026-06-22"])
    // Load testing: unlinked by its own start, so Integration's slip doesn't reach it.
    expect(at("Load testing")).toEqual(["original@2026-07-06"])
    // Pilot: planned 07-13…07-20 after Load testing; re-estimated to 3 weeks.
    expect(at("Pilot")).toEqual(["original@2026-07-20", "reestimate@2026-07-27"])
    // Rollout and Checkout flow take the latest of their Steps': General availability.
    expect(at("General availability")).toEqual(["forecast@2026-08-03", "original@2026-07-27"])
    expect(at("Rollout")).toEqual(["forecast@2026-08-03", "original@2026-07-27"])
    expect(at("Checkout flow")).toEqual(["forecast@2026-08-03", "original@2026-07-27"])
  })
})

describe("F8 — Area banding", () => {
  const feat = (name: string, area?: string) =>
    `[[feature]]\nname = "${name}"\nstart = 2026-06-01\noriginal = 2026-06-15\n` +
    (area === undefined ? "" : `area = ${JSON.stringify(area)}\n`)

  const bandsOf = (source: string) => buildPlan(parseAsV3(source), TODAY)
  const names = (source: string) => bandsOf(source).rows.map((r) => r.name)

  it("a plan with no Areas is one unlabelled band in authored order", () => {
    const plan = bandsOf(feat("A") + feat("B") + feat("C"))
    expect(plan.rows.map((r) => r.name)).toEqual(["A", "B", "C"])
    expect(plan.bands).toEqual([{ area: undefined, start: 0, span: 3 }])
  })

  it("groups scattered Features and orders bands by first appearance", () => {
    const source =
      feat("Deck", "Training") + feat("Email", "Communication") + feat("Trainers", "Training")
    expect(names(source)).toEqual(["Deck", "Trainers", "Email"])
    expect(bandsOf(source).bands).toEqual([
      { area: "Training", start: 0, span: 2 },
      { area: "Communication", start: 2, span: 1 },
    ])
  })

  it("puts ungrouped Features first, in a band with no Area", () => {
    const source = feat("Deck", "Training") + feat("Loose") + feat("Trainers", "Training")
    expect(names(source)).toEqual(["Loose", "Deck", "Trainers"])
    expect(bandsOf(source).bands).toEqual([
      { area: undefined, start: 0, span: 1 },
      { area: "Training", start: 1, span: 2 },
    ])
  })

  it("omits the ungrouped band entirely when every Feature has an Area", () => {
    expect(bandsOf(feat("A", "Training")).bands).toEqual([{ area: "Training", start: 0, span: 1 }])
  })

  it("matches Area names case-insensitively, labelling with the first spelling", () => {
    const source = feat("A", "Training") + feat("B", "training") + feat("C", "TRAINING")
    expect(bandsOf(source).bands).toEqual([{ area: "Training", start: 0, span: 3 }])
  })

  it("trims surrounding whitespace before matching", () => {
    const source = feat("A", "Training") + feat("B", "  Training  ")
    expect(bandsOf(source).bands).toEqual([{ area: "Training", start: 0, span: 2 }])
  })

  it("rejects an empty Area — omit the key to mean ungrouped", () => {
    expect(() => bandsOf(feat("A", ""))).toThrow(PlanParseError)
    expect(() => bandsOf(feat("A", "   "))).toThrow(PlanParseError)
  })

  it("bands cover every row exactly once, in order", () => {
    const plan = bandsOf(feat("A", "X") + feat("B") + feat("C", "Y") + feat("D", "X"))
    const covered = plan.bands.flatMap((b) =>
      plan.rows.slice(b.start, b.start + b.span).map((r) => r.name),
    )
    expect(covered).toEqual(plan.rows.map((r) => r.name))
  })

  it("does not let an Area scope Feature names — a Milestone still joins across bands", () => {
    const source =
      feat("Deck", "Training") +
      feat("Email", "Communication") +
      `[[milestone]]\nname = "Go-live"\nweek = 2026-06-22\nrequires = ["Deck", "Email"]\n`
    expect(bandsOf(source).milestones[0].unmet).toEqual(["Deck", "Email"])
  })

  it("Areas do not affect the plan's week span", () => {
    const plain = bandsOf(feat("A") + feat("B"))
    const grouped = bandsOf(feat("A", "X") + feat("B", "Y"))
    expect(grouped.weeks).toEqual(plain.weeks)
  })
})

describe("Breaks — drawn only", () => {
  const leaf = `[[feature]]\nname = "X"\nstart = 2026-06-01\noriginal = 2026-06-22\n`
  const off = (body: string) => `[[break]]\nname = "Break"\n${body}\n`

  it("snaps from/to to Mondays, and defaults `to` to the week of `from`", () => {
    const plan = buildPlan(
      parseAsV3(leaf + off("from = 2026-06-10\nto = 2026-06-19") + off("from = 2026-06-24")),
      TODAY,
    )
    expect(plan.breaks).toEqual([
      { name: "Break", from: "2026-06-08", to: "2026-06-15" },
      { name: "Break", from: "2026-06-22", to: "2026-06-22" },
    ])
  })

  it("moves no date and never widens the span", () => {
    const plain = buildPlan(parseAsV3(leaf), TODAY)
    const withOff = buildPlan(parseAsV3(leaf + off("from = 2026-06-08\nto = 2026-09-28")), TODAY)
    expect(withOff.rows).toEqual(plain.rows)
    expect(withOff.weeks).toEqual(plain.weeks)
  })

  it("rejects `to` before `from`, and a missing `from`", () => {
    expect(() => parseAsV3(off("from = 2026-06-15\nto = 2026-06-08"))).toThrow(
      /break "Break": `to` is before `from`/,
    )
    expect(() => parseAsV3(off(""))).toThrow(/missing `from`/)
  })

  it("rejects a misspelled block header instead of dropping it", () => {
    expect(() => parseAsV3(`[[brake]]\nname = "Break"\nfrom = 2026-06-15\n`)).toThrow(
      /unknown block \[\[brake\]\]/,
    )
    expect(() => parseAsV3(`dates = [2026-06-15]\n${leaf}`)).not.toThrow()
  })

  it("accepts `to` in the same week as `from`", () => {
    expect(() => parseAsV3(off("from = 2026-06-19\nto = 2026-06-15"))).not.toThrow()
  })
})

describe("tallyPlan — the at-a-glance readout above the grid", () => {
  it("counts every Feature of the sample by state, and milestones with unmet requirements", () => {
    const t = tallyPlan(buildPlan(parseAsV3(SAMPLE_PLAN), TODAY))
    expect(t).toEqual({
      features: 5,
      onTime: 1,
      late: 1,
      onTrack: 1,
      atRisk: 1,
      offTrack: 1,
      planned: 0,
      inFlight: 0,
      slipping: 0,
      slipCauses: 0,
      milestones: 3,
      unmetMilestones: 3,
    })
  })

  it("counts leaves only, so a parent never double-counts its children", () => {
    const src = `
[[feature]]
name = "Checkout"
[[feature]]
name = "Cart"
parent = "Checkout"
start = 2026-06-01
weeks = 2
[[feature]]
name = "Pay"
parent = "Checkout"
weeks = 1
status = "at-risk"
countermeasure = "Pair on the vendor API"
`
    const t = tallyPlan(buildPlan(parseAsV3(src), TODAY))
    expect(t.features).toBe(2)
    expect(t.slipping).toBe(1) // Cart, due 06-08, is overdue
    expect(t.atRisk).toBe(1)
  })

  it("counts a Feature with its own Original Estimate beside its Steps (ADR-0008)", () => {
    const steps = `
[[step]]
feature = "Pay"
name = "Design"
weeks = 1
delivered = 2026-06-01
[[step]]
feature = "Pay"
name = "Build"
weeks = 2
delivered = 2026-06-15
`
    const derived = tallyPlan(
      buildPlan(parseMacroplan(`[[feature]]\nname = "Pay"\nstart = 2026-06-01\n` + steps), TODAY),
    )
    expect(derived).toMatchObject({ features: 2, onTime: 2, late: 0 })
    const promised =
      `[[feature]]\nname = "Pay"\nstart = 2026-06-01\noriginal = 2026-06-08\n` + steps
    const t = tallyPlan(buildPlan(parseMacroplan(promised), TODAY))
    expect(t).toMatchObject({ features: 3, onTime: 2, late: 1 })
  })

  it("counts a Feature whose Steps are planned past its own Original Estimate as its own slip", () => {
    const src = `
[[feature]]
name = "Pay"
start = 2026-06-15
original = 2026-06-22
[[step]]
feature = "Pay"
name = "Build"
weeks = 3
`
    const t = tallyPlan(buildPlan(parseMacroplan(src), TODAY))
    expect(t).toMatchObject({ features: 2, inFlight: 1, slipping: 1, slipCauses: 1 })
  })

  it("splits Features with no Status into planned, in flight and slipping, and counts the causes", () => {
    const src = `
[[feature]]
name = "Checkout"
[[feature]]
name = "Cart"
parent = "Checkout"
start = 2026-06-01
weeks = 1
[[feature]]
name = "Pay"
parent = "Checkout"
weeks = 1
[[feature]]
name = "Receipt"
parent = "Checkout"
weeks = 1
[[feature]]
name = "Search"
start = 2026-06-15
original = 2026-06-22
[[feature]]
name = "Later"
start = 2026-07-06
original = 2026-07-13
`
    // Now is 06-15: Cart (due 06-01) is overdue and pushes Pay and Receipt.
    const t = tallyPlan(buildPlan(parseAsV3(src), TODAY))
    expect(t).toMatchObject({ planned: 1, inFlight: 1, slipping: 3, slipCauses: 1 })
  })
})
