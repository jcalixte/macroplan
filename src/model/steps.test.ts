import { describe, it, expect } from "vitest"
import { parseMacroplan } from "./parse"
import { buildPlan } from "./plan"
import type { FeatureRow, Plan } from "./types"

const TODAY = "2026-06-17" // week of Mon 2026-06-15

const build = (source: string): Plan => buildPlan(parseMacroplan(source), TODAY)
const onPlan = (source: string): Plan => buildPlan(parseMacroplan(source), "2026-06-01")
const row = (plan: Plan, id: string): FeatureRow => {
  const r = plan.rows.find((x) => x.id === id)
  if (!r) throw new Error(`no row ${id}`)
  return r
}

const feature = (name: string, extra = "") => `[[feature]]\nname = "${name}"\n${extra}\n`
const step = (feature: string, name: string, extra = "") =>
  `[[step]]\nfeature = "${feature}"\nname = "${name}"\n${extra}\n`
const payments =
  feature("Payments", "start = 2026-06-01") +
  step("Payments", "Design", "weeks = 2") +
  step("Payments", "Build", "weeks = 3")

describe("[[step]] blocks", () => {
  it("parses steps under a feature", () => {
    const plan = onPlan(payments)
    expect(plan.rows.map((r) => r.id)).toEqual([
      "Payments",
      "Payments › Design",
      "Payments › Build",
    ])
    expect(plan.rows.map((r) => r.kind)).toEqual(["feature", "step", "step"])
    expect(row(plan, "Payments › Build").startWeek).toBe("2026-06-15")
  })

  it("nests a step under a step", () => {
    const plan = onPlan(
      feature("Payments", "start = 2026-06-01") +
        step("Payments", "Build") +
        step("Payments", "API", 'parent = "Build"\nweeks = 1'),
    )
    const api = row(plan, "Payments › API")
    expect(api.parent).toBe("Payments › Build")
    expect(api.depth).toBe(2)
  })

  it("allows the same step name under different features", () => {
    const plan = onPlan(
      payments +
        feature("Onboarding", "start = 2026-06-01") +
        step("Onboarding", "Design", "weeks = 1"),
    )
    const ids = plan.rows.map((r) => r.id)
    expect(ids).toContain("Payments › Design")
    expect(ids).toContain("Onboarding › Design")
  })

  it("rejects duplicate step name within a feature", () => {
    expect(() => parseMacroplan(payments + step("Payments", "Design", "weeks = 1"))).toThrow(
      /duplicate step name "Design" in "Payments"/,
    )
  })

  it("rejects parent from another feature", () => {
    const source =
      payments +
      feature("Onboarding", "start = 2026-06-01") +
      step("Onboarding", "Welcome", "weeks = 1") +
      step("Payments", "API", 'parent = "Welcome"\nweeks = 1')
    expect(() => parseMacroplan(source)).toThrow(/names no Step of "Payments"/)
  })

  it("rejects a step naming itself or a cycle", () => {
    expect(() =>
      parseMacroplan(payments + step("Payments", "X", 'parent = "X"\nweeks = 1')),
    ).toThrow(/names the Step itself/)
    expect(() =>
      parseMacroplan(
        payments +
          step("Payments", "A", 'parent = "B"\nweeks = 1') +
          step("Payments", "B", 'parent = "A"\nweeks = 1'),
      ),
    ).toThrow(/forms a cycle/)
  })

  it("rejects feature naming no Feature", () => {
    expect(() => parseMacroplan(payments + step("Nope", "X", "weeks = 1"))).toThrow(
      /step "Nope › X": `feature` "Nope" names no Feature/,
    )
  })

  it("rejects original on a step", () => {
    expect(() => parseMacroplan(payments + step("Payments", "X", "original = 2026-06-01"))).toThrow(
      /use `weeks`/,
    )
  })

  it("rejects area on a step", () => {
    expect(() =>
      parseMacroplan(payments + step("Payments", "X", 'area = "Ops"\nweeks = 1')),
    ).toThrow(/sits in its Feature's Area/)
  })

  it("rejects weeks on a feature", () => {
    expect(() =>
      parseMacroplan(feature("Solo", "start = 2026-06-01\noriginal = 2026-06-08\nweeks = 2")),
    ).toThrow(/never sized in weeks/)
  })

  it("names a Step in a missing-weeks error", () => {
    expect(() => parseMacroplan(payments + step("Payments", "X"))).toThrow(
      /step "Payments › X": missing `weeks` — a Step plans its Duration/,
    )
  })

  it("names the anchor by Feature in a v4 file", () => {
    expect(() =>
      parseMacroplan("macroplan_version = 4\n" + feature("P") + step("P", "A", "weeks = 1")),
    ).toThrow(/the first Step under "P" anchors the chain/)
  })

  it("keeps file order per feature, whatever the block order", () => {
    const source =
      step("Payments", "Design", "weeks = 2") +
      step("Onboarding", "Welcome", "weeks = 1") +
      feature("Payments", "start = 2026-06-01") +
      step("Payments", "Build", "weeks = 3") +
      feature("Onboarding", "start = 2026-06-01") +
      step("Onboarding", "Tour", "weeks = 1")
    const plan = onPlan(source)
    expect(plan.rows.map((r) => r.id)).toEqual([
      "Payments",
      "Payments › Design",
      "Payments › Build",
      "Onboarding",
      "Onboarding › Welcome",
      "Onboarding › Tour",
    ])
    expect(row(plan, "Payments › Build").startWeek).toBe("2026-06-15")
  })

  it("names the cause of a slip by id", () => {
    const plan = build(payments) // Design was due 06-08 and is still open
    expect(row(plan, "Payments › Build").slip?.pushedBy).toBe("Payments › Design")
  })
})

describe("a Feature's own Original Estimate over its Steps (ADR-0008)", () => {
  // Payments' Steps plan Design 06-01…06-08, then Build 06-15…06-29.
  const promised = (original: string, steps = payments.slice(feature("Payments").length)) =>
    feature("Payments", `start = 2026-06-01\noriginal = ${original}`) + steps
  const marks = (r: FeatureRow) => r.markers.map((m) => `${m.kind}@${m.week}`).sort()

  it("keeps an authored promise as the Feature's Original Estimate", () => {
    const p = row(onPlan(promised("2026-07-13")), "Payments")
    expect(marks(p)).toEqual(["forecast@2026-06-29", "original@2026-07-13"])
    expect(p.slip).toBeUndefined()
  })

  it("leaves the Steps' own baselines alone", () => {
    expect(marks(row(onPlan(promised("2026-06-22")), "Payments › Build"))).toEqual([
      "original@2026-06-29",
    ])
  })

  it("shows Steps planned past the promise as a slip caused by the breakdown", () => {
    const p = row(onPlan(promised("2026-06-22")), "Payments")
    expect(p.forecastWeek).toBe("2026-06-29")
    expect(p.committedEndWeek).toBe("2026-06-22")
    expect(p.slip).toEqual({ weeks: 1, breakdown: true })
  })

  it("names the Step that moved when one pushed past the promise", () => {
    // Today 06-17: Design (due 06-08) is open, so Build is forecast 06-22…07-06.
    const p = row(build(promised("2026-06-29")), "Payments")
    expect(p.slip).toEqual({ weeks: 1, pushedBy: "Payments › Design" })
  })

  it("judges the Delivery against the promise, not the Steps' plan", () => {
    const steps =
      step("Payments", "Design", "weeks = 2\ndelivered = 2026-06-08") +
      step("Payments", "Build", "weeks = 3\ndelivered = 2026-06-29")
    expect(row(build(feature("Payments", "start = 2026-06-01") + steps), "Payments").onTime).toBe(
      true,
    )
    const p = row(build(promised("2026-06-22", steps)), "Payments")
    expect(p.onTime).toBe(false)
    expect(marks(p)).toEqual(["delivered-late@2026-06-29", "original@2026-06-22"])
  })

  it("still derives reestimates and delivered", () => {
    for (const key of ["reestimates = [2026-07-20]", "delivered = 2026-06-29"]) {
      expect(() => parseMacroplan(promised(`2026-07-13\n${key}`))).toThrow(
        /is derived from its Steps/,
      )
    }
  })
})

describe("versions", () => {
  const legacy = `[[feature]]\nname = "Root"\n[[feature]]\nname = "Child"\nparent = "Root"\nstart = 2026-06-01\nweeks = 1\n`

  it("rejects legacy nesting without a marker", () => {
    expect(() => parseMacroplan(legacy)).toThrow(/write this block as \[\[step\]\]/)
    expect(() => parseMacroplan(legacy)).toThrow(/feature = "Root"/)
    expect(() => parseMacroplan(legacy)).toThrow(/read as 5/)
  })

  it("names the root Feature through a chain of legacy parents", () => {
    const src = legacy + `[[feature]]\nname = "Leaf"\nparent = "Child"\nweeks = 1\n`
    expect(() => parseMacroplan(src)).toThrow(/feature = "Root"/)
  })

  it("reads v3 nesting as steps", () => {
    const source =
      `macroplan_version = 3\n` +
      legacy +
      `[[milestone]]\nname = "M"\nweek = 2026-06-08\nrequires = ["Child"]\n`
    const done = buildPlan(
      parseMacroplan(source.replace("weeks = 1\n", "weeks = 1\ndelivered = 2026-06-01\n")),
      TODAY,
    )
    const child = row(done, "Root › Child")
    expect(child.kind).toBe("step")
    expect(child.parent).toBe("Root")
    expect(done.milestones[0].unmet).toEqual([])
    expect(buildPlan(parseMacroplan(source), TODAY).milestones[0].unmet).toEqual(["Root › Child"])
  })

  it("rejects step in a v3 file", () => {
    expect(() => parseMacroplan(`macroplan_version = 3\n` + payments)).toThrow(
      /`\[\[step\]\]` needs macroplan_version = 4/,
    )
  })

  it("rejects a milestone requiring a step in v4", () => {
    expect(() =>
      parseMacroplan(
        payments + `[[milestone]]\nname = "M"\nweek = 2026-06-22\nrequires = ["Design"]\n`,
      ),
    ).toThrow(/requires Features, not Steps/)
  })

  it("lets a milestone require a Feature in v4", () => {
    const plan = build(
      payments + `[[milestone]]\nname = "M"\nweek = 2026-06-22\nrequires = ["Payments"]\n`,
    )
    expect(plan.milestones[0].unmet).toEqual(["Payments"])
  })
})

describe("step validation", () => {
  it("rejects note on a step, pointing to problem", () => {
    expect(() =>
      parseMacroplan(feature("A", "start = 2026-06-01") + step("A", "S", 'weeks = 1\nnote = "x"')),
    ).toThrow(/`note`.*`problem`/)
  })

  it("distinguishes a wrong-typed feature from a missing one", () => {
    const wrong = `[[feature]]\nname = "A"\nstart = 2026-06-01\n[[step]]\nname = "S"\nfeature = 3\nweeks = 1\n`
    expect(() => parseMacroplan(wrong)).toThrow(/`feature` must be a Feature name/)
    const missing = `[[feature]]\nname = "A"\nstart = 2026-06-01\n[[step]]\nname = "S"\nweeks = 1\n`
    expect(() => parseMacroplan(missing)).toThrow(/missing `feature`/)
  })

  it("rejects a Feature name that collides with a Step id", () => {
    const src =
      feature("A", "start = 2026-06-01") +
      step("A", "B", "weeks = 1") +
      feature("A › B", "start = 2026-06-01")
    expect(() => parseMacroplan(src)).toThrow(
      /feature "A › B": its name collides with Step "B" of "A" — rename one/,
    )
  })
})

describe("a Step that starts `with` another", () => {
  // Spec 06-01…06-08 → Dev { iOS 06-15…06-22 ‖ Android with iOS } → Release.
  const app = ({ spec = "", ios = "", android = "weeks = 1", release = "weeks = 1" } = {}) =>
    feature("App", "start = 2026-06-01") +
    step("App", "Spec", `weeks = 2\n${spec}`) +
    step("App", "Dev") +
    step("App", "iOS", `parent = "Dev"\nweeks = 2\n${ios}`) +
    step("App", "Android", `parent = "Dev"\nwith = "iOS"\n${android}`) +
    step("App", "Release", release)
  const original = (r: FeatureRow) => r.markers.find((m) => m.kind === "original")?.week

  it("starts the week the named Step starts", () => {
    const plan = onPlan(app())
    expect(row(plan, "App › Android").startWeek).toBe("2026-06-15")
    expect(original(row(plan, "App › Android"))).toBe("2026-06-15")
  })

  it("makes the next Step wait for whichever ends later", () => {
    expect(row(onPlan(app()), "App › Release").startWeek).toBe("2026-06-29")
    expect(original(row(onPlan(app()), "App › Release"))).toBe("2026-06-29")
    const longer = onPlan(app({ android: "weeks = 3" }))
    expect(row(longer, "App › Release").startWeek).toBe("2026-07-06")
    expect(original(row(longer, "App › Release"))).toBe("2026-07-06")
    expect(original(row(longer, "App › Dev"))).toBe("2026-06-29")
  })

  it("moves with a slip before the named Step, which pushes it too", () => {
    const plan = onPlan(app({ spec: "reestimate_weeks = [3]" }))
    expect(row(plan, "App › iOS").startWeek).toBe("2026-06-22")
    const android = row(plan, "App › Android")
    expect(android.startWeek).toBe("2026-06-22")
    expect(original(android)).toBe("2026-06-15")
    expect(android.slip?.pushedBy).toBe("App › Spec")
  })

  it("is not moved by the named Step's own slip", () => {
    const plan = onPlan(app({ ios: "reestimate_weeks = [4]" }))
    expect(row(plan, "App › Android").startWeek).toBe("2026-06-15")
    expect(row(plan, "App › Android").slip).toBeUndefined()
    expect(row(plan, "App › Release").startWeek).toBe("2026-07-13")
  })

  it("is not out of order when delivered before the named Step", () => {
    const plan = build(
      app({ spec: "delivered = 2026-06-08", android: "weeks = 1\ndelivered = 2026-06-15" }),
    )
    expect(row(plan, "App › iOS").delivered).toBe(false)
    expect(row(plan, "App › Android").outOfOrder).toBe(false)
  })

  it("is out of order when delivered before a Step the named one waits for", () => {
    const plan = build(app({ android: "weeks = 1\ndelivered = 2026-06-15" }))
    expect(row(plan, "App › Spec").delivered).toBe(false)
    expect(row(plan, "App › Android").outOfOrder).toBe(true)
  })

  it("names a Step with Steps: starts when its first Step starts", () => {
    const plan = onPlan(
      feature("App", "start = 2026-06-01") +
        step("App", "Spec", "weeks = 2") +
        step("App", "Dev") +
        step("App", "iOS", 'parent = "Dev"\nweeks = 2') +
        step("App", "Docs", 'with = "Dev"\nweeks = 1'),
    )
    expect(row(plan, "App › Docs").startWeek).toBe("2026-06-15")
  })

  it("leaves a plan without `with` scheduled as before", () => {
    const plan = onPlan(payments)
    expect(row(plan, "Payments › Build").startWeek).toBe("2026-06-15")
  })

  it("rejects `with` naming no Step of its Feature", () => {
    expect(() => parseMacroplan(app().replace('with = "iOS"', 'with = "Web"'))).toThrow(
      /`with` "Web" names no Step of "App"/,
    )
  })

  it("rejects `with` naming the Step itself or a later one", () => {
    expect(() => parseMacroplan(app().replace('with = "iOS"', 'with = "Android"'))).toThrow(
      /`with` names the Step itself/,
    )
    expect(() => parseMacroplan(app().replace('with = "iOS"', 'with = "Release"'))).toThrow(
      /`with` "Release" must name a Step that starts before this one/,
    )
    expect(() => parseMacroplan(app({ ios: 'with = "Dev"' }))).toThrow(
      /`with` "Dev" must name a Step that starts before this one/,
    )
  })

  it("rejects `with` together with `start`", () => {
    expect(() => parseMacroplan(app({ android: "weeks = 1\nstart = 2026-06-15" }))).toThrow(
      /`with` and `start` both set where this Step starts — keep one/,
    )
  })

  it("rejects `with` on the first Step in a v4 file", () => {
    const source =
      "macroplan_version = 4\n" +
      feature("App") +
      step("App", "Spec", 'with = "Build"\nweeks = 2') +
      step("App", "Build", "weeks = 1")
    expect(() => parseMacroplan(source)).toThrow(
      /the first Step under "App" anchors the chain with `start` — it has no earlier Step to start `with`/,
    )
  })

  it("rejects `with` on a Step with Steps", () => {
    const withOnParent = app().replace('name = "Dev"\n', 'name = "Dev"\nwith = "Spec"\n')
    expect(() => parseMacroplan(withOnParent)).toThrow(
      /`with` goes on a Step without Steps — set it on the first Step inside "Dev"/,
    )
  })
})

describe("a Feature's `start` anchors its Steps (v5)", () => {
  const order = (extra = "") =>
    feature("Order", `start = 2027-01-04\n${extra}`) +
    step("Order", "Payment form", "weeks = 2") +
    step("Order", "Refunds", "weeks = 3") +
    step("Order", "Receipts", 'with = "Refunds"\nweeks = 1')

  it("starts the first Step at the Feature's `start`", () => {
    const plan = buildPlan(parseMacroplan(order()), "2026-12-01")
    expect(row(plan, "Order").startWeek).toBe("2027-01-04")
    expect(row(plan, "Order › Payment form").startWeek).toBe("2027-01-04")
    expect(row(plan, "Order › Refunds").startWeek).toBe("2027-01-18")
    expect(row(plan, "Order › Receipts").startWeek).toBe("2027-01-18")
  })

  it("starts the first leaf Step at the Feature's `start` through nested Steps", () => {
    const source =
      feature("Order", "start = 2027-01-04") +
      step("Order", "Build") +
      step("Order", "API", 'parent = "Build"\nweeks = 1')
    const plan = buildPlan(parseMacroplan(source), "2026-12-01")
    expect(row(plan, "Order › API").startWeek).toBe("2027-01-04")
  })

  it("requires `start` on a Feature with Steps", () => {
    expect(() =>
      parseMacroplan(feature("Order") + step("Order", "Payment form", "weeks = 2")),
    ).toThrow(/feature "Order": missing `start` — its Steps start there/)
  })

  it("rejects `start` on the first Step, pointing to the Feature", () => {
    const source = feature("Order") + step("Order", "Payment form", "start = 2027-01-04\nweeks = 2")
    expect(() => parseMacroplan(source)).toThrow(
      /step "Order › Payment form": the first Step starts at its Feature's `start` — move `start` to feature "Order", or declare macroplan_version = 4/,
    )
  })

  it("rejects `with` on the first Step", () => {
    const source =
      feature("Order", "start = 2027-01-04") +
      step("Order", "A", 'with = "B"\nweeks = 1') +
      step("Order", "B", "weeks = 1")
    expect(() => parseMacroplan(source)).toThrow(
      /the first Step under "Order" starts at the Feature's `start` — it has no earlier Step to start `with`/,
    )
  })

  it("lets a later Step unlink with its own `start`", () => {
    const source = order().replace("weeks = 3", "start = 2027-03-01\nweeks = 3")
    const plan = buildPlan(parseMacroplan(source), "2026-12-01")
    expect(row(plan, "Order › Refunds").startWeek).toBe("2027-03-01")
  })

  it("rejects a later Step starting before its Feature", () => {
    const source = order().replace("weeks = 3", "start = 2026-12-28\nweeks = 3")
    expect(() => parseMacroplan(source)).toThrow(
      /step "Order › Refunds": `start` is before its Feature's `start` \(2027-01-04\)/,
    )
  })

  it("reads a v4 file with `start` on the first Step as before", () => {
    const v4 =
      "macroplan_version = 4\n" +
      feature("Order") +
      step("Order", "Payment form", "start = 2027-01-04\nweeks = 2") +
      step("Order", "Refunds", "weeks = 3")
    const plan = buildPlan(parseMacroplan(v4), "2026-12-01")
    expect(row(plan, "Order").startWeek).toBe("2027-01-04")
    expect(row(plan, "Order › Refunds").startWeek).toBe("2027-01-18")
    expect(() =>
      parseMacroplan(v4.replace('name = "Order"\n', 'name = "Order"\nstart = 2027-01-04\n')),
    ).toThrow(/`start` is derived from its Steps/)
  })
})
