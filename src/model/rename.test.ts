import { describe, expect, it } from "vitest"
import { applyReplacements, isTaken, mapOffset, renameEdits, targetAt, type Target } from "./rename"
import { parseMacroplan } from "./parse"

const PLAN = `macroplan_version = 5

[[feature]]
name = "Canada · Cadrage"
area = "B2B2C Canada"
start = 2026-12-07

[[feature]]
name = "Canada · Build" # the build
start = 2027-01-04

[[step]]
feature = "Canada · Cadrage"
name = "Brief métier"
weeks = 1
delivered = 2026-12-07

[[step]]
feature = "Canada · Cadrage"
name = "Ateliers"
weeks = 2

[[step]]
feature = "Canada · Build"
name = "Canada · Cadrage"
weeks = 3

[[milestone]]
name = "Go"
week = 2027-02-01
requires = [
  "Canada · Build", # comment with "Canada · Cadrage"
  "Canada · Cadrage",
]
`

const rename = (source: string, target: Target, to: string) =>
  applyReplacements(source, renameEdits(source, target, to))
const feature = (name: string): Target => ({ kind: "feature", name })

describe("targetAt", () => {
  it("names the Feature whose block holds the caret", () => {
    expect(targetAt(PLAN, PLAN.indexOf("start = 2026-12-07"))).toEqual(feature("Canada · Cadrage"))
    expect(targetAt(PLAN, PLAN.indexOf("[[feature]]"))).toEqual(feature("Canada · Cadrage"))
  })

  it("names the Area on a Feature's `area` line", () => {
    expect(targetAt(PLAN, PLAN.indexOf("area ="))).toEqual({ kind: "area", name: "B2B2C Canada" })
  })

  it("names the Step whose block holds the caret, and its Feature on its `feature` line", () => {
    expect(targetAt(PLAN, PLAN.indexOf("weeks = 2"))).toEqual({
      kind: "step",
      feature: "Canada · Cadrage",
      name: "Ateliers",
    })
    expect(targetAt(PLAN, PLAN.indexOf('feature = "Canada · Build"'))).toEqual(
      feature("Canada · Build"),
    )
  })

  it("names the Step a `parent` or `with` line points at", () => {
    const src = `[[step]]\nfeature = "F"\nname = "B"\nwith = "A"\nparent = "P"\nweeks = 1\n`
    expect(targetAt(src, src.indexOf("with"))).toEqual({ kind: "step", feature: "F", name: "A" })
    expect(targetAt(src, src.indexOf("parent"))).toEqual({ kind: "step", feature: "F", name: "P" })
  })

  it("names the Feature under the caret in `requires`, else the Milestone", () => {
    const at = PLAN.indexOf('"Canada · Cadrage",') + 3
    expect(targetAt(PLAN, at)).toEqual(feature("Canada · Cadrage"))
    expect(targetAt(PLAN, PLAN.indexOf('name = "Go"'))).toEqual({
      kind: "milestone",
      name: "Go",
      index: 0,
    })
  })

  it("names a Break by its place among Breaks", () => {
    const src = `[[break]]\nname = "Noël"\nfrom = 2026-12-21\n\n[[break]]\nname = "Noël"\nfrom = 2027-12-20\n`
    expect(targetAt(src, src.lastIndexOf("from"))).toEqual({
      kind: "break",
      name: "Noël",
      index: 1,
    })
  })

  it("is null above the first block", () => {
    expect(targetAt(PLAN, 0)).toBeNull()
  })
})

describe("isTaken", () => {
  it("checks Feature names across the plan", () => {
    expect(isTaken(PLAN, feature("Canada · Cadrage"), "Canada · Build")).toBe(true)
    expect(isTaken(PLAN, feature("Canada · Cadrage"), "Canada · Cadrage")).toBe(false)
    expect(isTaken(PLAN, feature("Canada · Cadrage"), "Ateliers")).toBe(false)
  })

  it("checks Step names within their Feature only", () => {
    const step = { kind: "step", feature: "Canada · Cadrage", name: "Ateliers" } as const
    expect(isTaken(PLAN, step, "Brief métier")).toBe(true)
    // "Canada · Cadrage" is a Step of Canada · Build, not of Canada · Cadrage.
    expect(isTaken(PLAN, step, "Canada · Cadrage")).toBe(false)
  })

  it("checks Areas whatever the case, but lets an Area change its own case", () => {
    const src = `[[feature]]\nname = "A"\narea = "training"\n\n[[feature]]\nname = "B"\narea = "Comms"\n`
    const area = { kind: "area", name: "training" } as const
    expect(isTaken(src, area, "COMMS")).toBe(true)
    expect(isTaken(src, area, "Training")).toBe(false)
  })

  it("never refuses a Milestone or Break name", () => {
    expect(isTaken(PLAN, { kind: "milestone", name: "Go", index: 0 }, "Canada · Build")).toBe(false)
  })
})

describe("renameEdits: a Feature", () => {
  it("renames the Feature and every reference to it, and nothing else", () => {
    const out = rename(PLAN, feature("Canada · Cadrage"), "Canada · Discovery")
    expect(out).toBe(
      PLAN.replace('name = "Canada · Cadrage"\narea', 'name = "Canada · Discovery"\narea')
        .replaceAll('feature = "Canada · Cadrage"', 'feature = "Canada · Discovery"')
        .replace('  "Canada · Cadrage",\n]', '  "Canada · Discovery",\n]'),
    )
    // The Step of another Feature that shares the name, and the comment, stay.
    expect(out).toContain('name = "Canada · Cadrage"\nweeks = 3')
    expect(out).toContain('# comment with "Canada · Cadrage"')
    const plan = parseMacroplan(out)
    expect(plan.features.map((f) => f.name)).toContain("Canada · Discovery")
  })

  it("keeps a trailing comment on the renamed line", () => {
    expect(rename(PLAN, feature("Canada · Build"), "Build")).toContain('name = "Build" # the build')
  })

  it("matches literal strings and escaped basic strings by value", () => {
    const src = `[[feature]]
name = 'Say "hi"'
start = 2026-01-05

[[step]]
feature = "Say \\"hi\\""
name = "A"
weeks = 1

[[milestone]]
name = "M"
week = 2026-03-02
requires = ['Say "hi"']
`
    const out = rename(src, feature('Say "hi"'), "Hello")
    expect(out).toContain("name = 'Hello'")
    expect(out).toContain('feature = "Hello"')
    expect(out).toContain("requires = ['Hello']")
  })

  it("writes a basic string when the new name can't be a literal one", () => {
    const src = `[[feature]]\nname = 'Old'\nstart = 2026-01-05\n`
    expect(rename(src, feature("Old"), "It's \\ new")).toContain('name = "It\'s \\\\ new"')
  })

  it("renames a legacy Feature's `parent`", () => {
    const src = `macroplan_version = 3

[[feature]]
name = "Parent"
start = 2026-01-05

[[feature]]
parent = "Parent"
name = "Child"
start = 2026-01-05
original = 2026-01-12
`
    expect(rename(src, feature("Parent"), "Root")).toContain('parent = "Root"')
  })

  it("leaves keys inside multi-line strings alone", () => {
    const src = `[[feature]]
name = "Old"
start = 2026-01-05
learning = """
feature = "Old"
"""
`
    expect(rename(src, feature("Old"), "New")).toContain('learning = """\nfeature = "Old"\n"""')
  })

  it("handles CRLF line endings", () => {
    const src = PLAN.replaceAll("\n", "\r\n")
    const out = rename(src, feature("Canada · Cadrage"), "X")
    expect(out).toBe(rename(PLAN, feature("Canada · Cadrage"), "X").replaceAll("\n", "\r\n"))
  })

  it("changes nothing when the name is unknown", () => {
    expect(renameEdits(PLAN, feature("Nope"), "X")).toEqual([])
  })
})

describe("renameEdits: a Step, an Area, a Milestone, a Break", () => {
  const SRC = `[[feature]]
name = "Payments"
area = "Build"
start = 2026-01-05

[[feature]]
name = "Search"
area = " build "
start = 2026-01-05

[[step]]
feature = "Payments"
name = "Design"

[[step]]
feature = "Payments"
name = "Mockups"
parent = "Design"
weeks = 1

[[step]]
feature = "Payments"
name = "Review"
with = 'Design'
weeks = 1

[[step]]
feature = "Search"
name = "Design"
weeks = 1

[[milestone]]
name = "Go"
week = 2026-03-02

[[milestone]]
name = "Go"
week = 2026-04-06

[[break]]
name = "Noël"
from = 2026-12-21
`

  it("renames a Step with its Feature's `parent` and `with`, and not another Feature's Step", () => {
    const out = rename(SRC, { kind: "step", feature: "Payments", name: "Design" }, "UX")
    expect(out).toContain('feature = "Payments"\nname = "UX"')
    expect(out).toContain('parent = "UX"')
    expect(out).toContain("with = 'UX'")
    expect(out).toContain('feature = "Search"\nname = "Design"')
  })

  it("renames every spelling of an Area", () => {
    const out = rename(SRC, { kind: "area", name: "Build" }, "Delivery")
    expect(out.match(/area = "Delivery"/g)).toHaveLength(2)
  })

  it("renames only the Milestone at its place", () => {
    const out = rename(SRC, { kind: "milestone", name: "Go", index: 1 }, "Launch")
    expect(out).toContain('name = "Go"\nweek = 2026-03-02')
    expect(out).toContain('name = "Launch"\nweek = 2026-04-06')
  })

  it("renames a Break", () => {
    expect(rename(SRC, { kind: "break", name: "Noël", index: 0 }, "Fêtes")).toContain(
      'name = "Fêtes"\nfrom',
    )
  })

  it("keeps the source a valid plan", () => {
    const out = rename(SRC, { kind: "step", feature: "Payments", name: "Design" }, "UX")
    expect(() => parseMacroplan(out)).not.toThrow()
  })
})

describe("mapOffset", () => {
  const edits = [
    { from: 2, to: 5, insert: "abcdef" },
    { from: 10, to: 12, insert: "x" },
  ]
  it("keeps an offset before every edit", () => {
    expect(mapOffset(edits, 2)).toBe(2)
  })
  it("shifts an offset past edits by how much they grew", () => {
    expect(mapOffset(edits, 7)).toBe(10)
    expect(mapOffset(edits, 20)).toBe(22)
  })
  it("moves an offset inside a replaced value to before its closing quote", () => {
    expect(mapOffset(edits, 3)).toBe(7)
    expect(mapOffset(edits, 11)).toBe(13)
  })
})
