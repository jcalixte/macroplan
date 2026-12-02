import { describe, it, expect } from "vitest"
import { getCompletions, blockKeys } from "./completion"

/** Split a `|`-marked string into (source, caret offset). */
function atCaret(marked: string): [string, number] {
  const caret = marked.indexOf("|")
  return [marked.slice(0, caret) + marked.slice(caret + 1), caret]
}

/** The labels offered at the `|` marker, as if the author pressed Ctrl+Space. */
function labelsAt(marked: string): string[] {
  const [source, caret] = atCaret(marked)
  return getCompletions(source, caret, undefined, undefined, true)?.items.map((i) => i.label) ?? []
}

describe("completion context", () => {
  it("stays quiet on a bare line until the author types or asks", () => {
    expect(getCompletions(...atCaret("[[feature]]\n|"))).toBeNull()
    expect(getCompletions(...atCaret('[[milestone]]\nname = "M"\n\n|'))).toBeNull()
    expect(getCompletions(...atCaret("[[feature]]\n  |"))).toBeNull()
  })

  it("opens on the first letter or bracket without being asked", () => {
    const [source, caret] = atCaret("[[feature]]\ns|")
    expect(getCompletions(source, caret)?.items.map((i) => i.label)).toEqual(["start", "status"])
    expect(getCompletions(...atCaret("[|"))).not.toBeNull()
  })

  it("offers plan keys on an empty top-level line", () => {
    // Headers wait for a blank line above; at the very top there's nothing above.
    expect(labelsAt("|")).toEqual(["title", "start", "end"])
  })

  it("offers feature keys inside a [[feature]] block, no headers on the first line", () => {
    expect(labelsAt("[[feature]]\n|")).toEqual([
      "name",
      "start",
      "original",
      "reestimates",
      "delivered",
      "status",
      "learning",
      "problem",
      "countermeasure",
      "area",
    ])
  })

  it("describes start and original for a Feature in Step terms", () => {
    const [source, caret] = atCaret("[[feature]]\n|")
    const items = getCompletions(source, caret, undefined, undefined, true)?.items ?? []
    const detail = (l: string) => items.find((i) => i.label === l)?.detail
    expect(detail("start")).toBe("date — required unless it has Steps")
    expect(detail("original")).toBe("Original Estimate — date")
  })

  it("offers milestone keys inside a [[milestone]] block, no headers on the first line", () => {
    expect(labelsAt("[[milestone]]\n|")).toEqual(["name", "week", "requires"])
  })

  it("keeps offering remaining keys on a single new line, still without headers", () => {
    expect(labelsAt('[[milestone]]\nname = "M"\n|')).toEqual(["week", "requires"])
  })

  it("volunteers block headers only after a blank line (two new lines)", () => {
    const filled = '[[milestone]]\nname = "M"\nweek = 2026-01-01\nrequires = []'
    // Directly under the last property: nothing left to add ⇒ no popup.
    expect(getCompletions(...atCaret(`${filled}\n|`), undefined, undefined, true)).toBeNull()
    // A blank line signals a new block is wanted ⇒ offer the headers.
    expect(labelsAt(`${filled}\n\n|`)).toEqual([
      "[[feature]]",
      "[[step]]",
      "[[milestone]]",
      "[[break]]",
    ])
  })

  it("volunteers headers after a blank line even with keys still open", () => {
    expect(labelsAt('[[milestone]]\nname = "M"\n\n|')).toEqual([
      "week",
      "requires",
      "[[feature]]",
      "[[step]]",
      "[[milestone]]",
      "[[break]]",
    ])
  })

  it("offers break keys and dates inside an [[break]] block", () => {
    expect(labelsAt("[[break]]\n|")).toEqual(["name", "from", "to"])
    expect(labelsAt('[[break]]\nname = "Break"\nfrom = 2026-12-21\n|')).toEqual(["to"])
  })

  it("excludes keys already written in the current block", () => {
    const labels = labelsAt('[[feature]]\nname = "X"\noriginal = 2026-06-01\n|')
    expect(labels).not.toContain("name")
    expect(labels).not.toContain("original")
    expect(labels).toContain("start")
  })

  it("filters keys by the typed prefix", () => {
    expect(labelsAt("[[feature]]\nst|")).toEqual(["start", "status"])
  })

  it("completes a header from a leading bracket", () => {
    expect(labelsAt("[[f|")).toEqual(["[[feature]]"])
  })

  it("suggests status values after status =", () => {
    expect(labelsAt("[[feature]]\nstatus = |")).toEqual(["on-track", "at-risk", "off-track"])
  })

  it("filters status values by the typed prefix, inside an open quote", () => {
    expect(labelsAt('[[feature]]\nstatus = "o|')).toEqual(["on-track", "off-track"])
  })

  it("offers nothing once the status value's quote is closed", () => {
    expect(getCompletions(...atCaret('[[feature]]\nstatus = "on-track"|'))).toBeNull()
  })

  it("replaces through a closing quote already after the caret", () => {
    const at = (marked: string) => {
      const [source, caret] = atCaret(marked)
      const ctx = getCompletions(source, caret)!
      return source.slice(0, ctx.from) + ctx.items[0].insert + source.slice(ctx.to)
    }
    expect(at('[[feature]]\nstatus = "|"')).toBe('[[feature]]\nstatus = "on-track"')
    expect(at('[[feature]]\nstatus = "at|-risk"\n')).toBe('[[feature]]\nstatus = "at-risk"\n')
    const plan = '[[feature]]\nname = "Payments"\narea = "Core"\n\n'
    expect(at(plan + '[[feature]]\narea = "C|"')).toBe(plan + '[[feature]]\narea = "Core"')
    expect(at(plan + '[[milestone]]\nrequires = ["|"]')).toBe(
      plan + '[[milestone]]\nrequires = ["Payments"]',
    )
    expect(at(plan + "[[milestone]]\nrequires = [|]")).toBe(
      plan + '[[milestone]]\nrequires = ["Payments"]',
    )
  })

  it("suggests feature names inside a milestone requires array", () => {
    const source = '[[feature]]\nname = "Payments"\n\n[[milestone]]\nrequires = ["|'
    expect(labelsAt(source)).toEqual(["Payments"])
  })

  it("does not offer feature names outside a milestone block", () => {
    // `requires` is meaningless at the plan level, so there is nothing to add.
    expect(labelsAt('name = "Payments"\n\n[[feature]]\nrequires = ["|')).toEqual([])
  })

  it("returns nothing in a value position it cannot complete (a date)", () => {
    expect(getCompletions(...atCaret("[[feature]]\nstart = 2026-|"))).toBeNull()
  })
})

describe("date completion", () => {
  const TODAY = "2026-06-19"
  const datesAt = (marked: string) => {
    const [source, caret] = atCaret(marked)
    return getCompletions(source, caret, TODAY)
  }

  it("suggests today then the current-year prefix for an empty date value", () => {
    const ctx = datesAt("[[feature]]\nstart = |")!
    expect(ctx.items.map((i) => i.insert)).toEqual(["2026-06-19", "2026-"])
    expect(ctx.items.map((i) => i.detail)).toEqual(["today", "this year"])
  })

  it("offers the same for plan dates and milestone weeks", () => {
    expect(datesAt("end = |")!.items.map((i) => i.insert)).toEqual(["2026-06-19", "2026-"])
    expect(datesAt("[[break]]\nto = |")!.items.map((i) => i.insert)).toEqual([
      "2026-06-19",
      "2026-",
    ])
    expect(datesAt("[[milestone]]\nweek = |")!.items.map((i) => i.insert)).toEqual([
      "2026-06-19",
      "2026-",
    ])
  })

  it("inserts at the caret, replacing nothing", () => {
    const [source, caret] = atCaret("[[feature]]\ndelivered = |")
    const ctx = getCompletions(source, caret, TODAY)!
    expect([ctx.from, ctx.to]).toEqual([caret, caret])
  })

  it("offers a date for a fresh element in a reestimates array", () => {
    expect(datesAt("[[feature]]\nreestimates = [|")!.items.map((i) => i.insert)).toEqual([
      "2026-06-19",
      "2026-",
    ])
    expect(
      datesAt("[[feature]]\nreestimates = [2026-01-01, |")!.items.map((i) => i.insert),
    ).toEqual(["2026-06-19", "2026-"])
  })

  it("stays out of the way once a date is being typed", () => {
    expect(datesAt("[[feature]]\nstart = 2|")).toBeNull()
    expect(datesAt("[[feature]]\nstart = 2026-|")).toBeNull()
    expect(datesAt("[[feature]]\nreestimates = [2026-0|")).toBeNull()
  })
})

describe("completion replace range", () => {
  it("replaces the typed prefix, not the whole line", () => {
    const source = "[[feature]]\nst"
    const ctx = getCompletions(source, source.length)!
    expect(source.slice(ctx.from, ctx.to)).toBe("st")
  })

  it("replaces a partial bracketed header from the bracket", () => {
    const source = "[[f"
    const ctx = getCompletions(source, source.length)!
    expect(source.slice(ctx.from, ctx.to)).toBe("[[f")
    expect(ctx.items[0].insert).toBe("[[feature]]")
  })
})

describe("bracket header block separation", () => {
  /** The inserts offered at the `|` marker. */
  const insertsAt = (marked: string) => {
    const caret = marked.indexOf("|")
    const source = marked.slice(0, caret) + marked.slice(caret + 1)
    return getCompletions(source, caret)!.items.map((i) => i.insert)
  }

  it("prepends a blank line when a bare [ glues onto the block above", () => {
    // No blank line above ⇒ accepting must not weld the new block to the old one.
    expect(insertsAt('[[feature]]\nname = "X"\n[|')).toEqual([
      "\n[[feature]]",
      "\n[[step]]",
      "\n[[milestone]]",
      "\n[[break]]",
    ])
  })

  it("adds no leading newline when a blank line already separates the block", () => {
    expect(insertsAt('[[feature]]\nname = "X"\n\n[|')).toEqual([
      "[[feature]]",
      "[[step]]",
      "[[milestone]]",
      "[[break]]",
    ])
  })

  it("adds no leading newline at the very top of the document", () => {
    expect(insertsAt("[|")).toEqual(["[[feature]]", "[[step]]", "[[milestone]]", "[[break]]"])
  })
})

describe("area value completion", () => {
  const PLAN =
    '[[feature]]\nname = "Deck"\narea = "Training"\n\n' +
    '[[feature]]\nname = "Email"\narea = "Communication"\n\n'

  it("offers Areas already used in the plan", () => {
    expect(labelsAt(PLAN + '[[feature]]\nname = "X"\narea = |')).toEqual([
      "Training",
      "Communication",
    ])
  })

  it("filters by what has been typed, inside the opening quote", () => {
    expect(labelsAt(PLAN + '[[feature]]\nname = "X"\narea = "Tr|')).toEqual(["Training"])
  })

  it("keeps the first spelling when an Area is written in several cases", () => {
    const mixed =
      '[[feature]]\nname = "A"\narea = "Training"\n\n[[feature]]\nname = "B"\narea = "TRAINING"\n\n'
    expect(labelsAt(mixed + '[[feature]]\nname = "X"\narea = |')).toEqual(["Training"])
  })

  it("offers nothing in a plan with no Areas yet", () => {
    expect(labelsAt('[[feature]]\nname = "X"\narea = |')).toEqual([])
  })

  it("does not offer Areas for a milestone", () => {
    expect(labelsAt(PLAN + '[[milestone]]\nname = "M"\narea = |')).toEqual([])
  })
})

describe("step completion", () => {
  const PLAN =
    '[[feature]]\nname = "Payments"\n\n[[feature]]\nname = "Auth"\n\n' +
    '[[step]]\nname = "Build"\nfeature = "Payments"\n\n' +
    '[[step]]\nname = "Login"\nfeature = "Auth"\n\n'

  it("offers a [[step]] header", () => {
    expect(labelsAt(PLAN + "[|")).toContain("[[step]]")
    expect(labelsAt(PLAN + "[[st|")).toEqual(["[[step]]"])
  })

  it("offers Step keys inside a [[step]] block", () => {
    expect(labelsAt("[[step]]\n|")).toEqual([
      "feature",
      "parent",
      "name",
      "start",
      "with",
      "weeks",
      "reestimate_weeks",
      "delivered",
      "status",
      "problem",
      "countermeasure",
      "learning",
    ])
  })

  it("offers Feature names for a Step's feature", () => {
    expect(labelsAt(PLAN + '[[step]]\nname = "X"\nfeature = |')).toEqual(["Payments", "Auth"])
    expect(labelsAt(PLAN + '[[step]]\nname = "X"\nfeature = "Pa|')).toEqual(["Payments"])
  })

  it("offers only same-Feature Steps as a parent, never the block itself", () => {
    const own = PLAN + '[[step]]\nname = "Test"\nfeature = "Payments"\nparent = |'
    expect(labelsAt(own)).toEqual(["Build"])
    expect(labelsAt(PLAN + '[[step]]\nname = "Build"\nfeature = "Payments"\nparent = |')).toEqual(
      [],
    )
    expect(labelsAt(PLAN + '[[step]]\nname = "Z"\nfeature = "Auth"\nparent = |')).toEqual(["Login"])
  })

  it("offers same-Feature Steps for with, writing the feature when missing", () => {
    expect(labelsAt(PLAN + '[[step]]\nname = "Test"\nfeature = "Payments"\nwith = |')).toEqual([
      "Build",
    ])
    const [source, caret] = atCaret(PLAN + '[[step]]\nname = "Test"\nwith = "Lo|"\nweeks = 1')
    const ctx = getCompletions(source, caret, undefined, undefined, true)!
    const out = source.slice(0, ctx.from) + ctx.items[0].insert + source.slice(ctx.to)
    expect(out).toBe(PLAN + '[[step]]\nname = "Test"\nfeature = "Auth"\nwith = "Login"\nweeks = 1')
  })

  it("offers every Feature's Steps as a parent while the Step names no feature", () => {
    const [source, caret] = atCaret(PLAN + '[[step]]\nname = "Test"\nparent = |')
    const items = getCompletions(source, caret, undefined, undefined, true)?.items ?? []
    expect(items.map((i) => [i.label, i.detail])).toEqual([
      ["Build", "Step of Payments — also fills feature"],
      ["Login", "Step of Auth — also fills feature"],
    ])
  })

  it("writes the feature with the parent it picks", () => {
    const [source, caret] = atCaret(PLAN + '[[step]]\nname = "Test"\n  parent = "Lo|"\nweeks = 1')
    const ctx = getCompletions(source, caret, undefined, undefined, true)!
    expect(ctx.items.map((i) => i.label)).toEqual(["Login"])
    const out = source.slice(0, ctx.from) + ctx.items[0].insert + source.slice(ctx.to)
    expect(out).toBe(
      PLAN + '[[step]]\nname = "Test"\n  feature = "Auth"\n  parent = "Login"\nweeks = 1',
    )
  })

  it("tells same-named Steps of different Features apart by their Feature", () => {
    const twin = PLAN + '[[step]]\nname = "Build"\nfeature = "Auth"\n\n'
    const [source, caret] = atCaret(twin + '[[step]]\nname = "Test"\nparent = "Bu|')
    const items = getCompletions(source, caret, undefined, undefined, true)?.items ?? []
    expect(items.map((i) => i.insert)).toEqual([
      'feature = "Payments"\nparent = "Build"',
      'feature = "Auth"\nparent = "Build"',
    ])
  })

  it("does not offer parent, weeks or reestimate_weeks in a [[feature]] block", () => {
    const labels = labelsAt('[[feature]]\nname = "X"\n|')
    expect(labels).not.toContain("parent")
    expect(labels).not.toContain("weeks")
    expect(labels).not.toContain("reestimate_weeks")
    expect(labelsAt('[[feature]]\nname = "X"\nparent = |')).toEqual([])
  })

  it("offers Feature names, not Steps, for requires", () => {
    expect(labelsAt(PLAN + '[[milestone]]\nname = "M"\nrequires = [|')).toEqual([
      "Payments",
      "Auth",
    ])
  })

  it("completes a key containing an underscore", () => {
    expect(labelsAt('[[step]]\nname = "X"\nreestimate_|')).toEqual(["reestimate_weeks"])
  })
})

describe("blockKeys", () => {
  it("exports each block's keys, the ones the popup offers", () => {
    expect(blockKeys().feature.map((k) => k.label)).toEqual([
      "name",
      "start",
      "original",
      "reestimates",
      "delivered",
      "status",
      "learning",
      "problem",
      "countermeasure",
      "area",
    ])
    expect(blockKeys().break.map((k) => k.label)).toEqual(["name", "from", "to"])
  })
})
