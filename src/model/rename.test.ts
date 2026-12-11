import { describe, expect, it } from "vitest"
import { applyReplacements, featureAt, featureNames, mapOffset, renameFeature } from "./rename"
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

const rename = (source: string, from: string, to: string) =>
  applyReplacements(source, renameFeature(source, from, to))

describe("featureAt", () => {
  it("names the Feature whose block holds the caret", () => {
    expect(featureAt(PLAN, PLAN.indexOf("area ="))).toBe("Canada · Cadrage")
    expect(featureAt(PLAN, PLAN.indexOf("[[feature]]"))).toBe("Canada · Cadrage")
  })

  it("names a Step's Feature", () => {
    expect(featureAt(PLAN, PLAN.indexOf("Ateliers"))).toBe("Canada · Cadrage")
  })

  it("names the Feature a Milestone's `requires` string holds under the caret", () => {
    const at = PLAN.indexOf('"Canada · Cadrage",') + 3
    expect(featureAt(PLAN, at)).toBe("Canada · Cadrage")
    expect(featureAt(PLAN, PLAN.indexOf('name = "Go"'))).toBeNull()
  })

  it("is null above the first block", () => {
    expect(featureAt(PLAN, 0)).toBeNull()
  })
})

describe("featureNames", () => {
  it("lists every Feature's name", () => {
    expect(featureNames(PLAN)).toEqual(["Canada · Cadrage", "Canada · Build"])
  })
})

describe("renameFeature", () => {
  it("renames the Feature and every reference to it, and nothing else", () => {
    const out = rename(PLAN, "Canada · Cadrage", "Canada · Discovery")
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
    expect(rename(PLAN, "Canada · Build", "Build")).toContain('name = "Build" # the build')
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
    const out = rename(src, 'Say "hi"', "Hello")
    expect(out).toContain("name = 'Hello'")
    expect(out).toContain('feature = "Hello"')
    expect(out).toContain("requires = ['Hello']")
  })

  it("writes a basic string when the new name can't be a literal one", () => {
    const src = `[[feature]]\nname = 'Old'\nstart = 2026-01-05\n`
    expect(rename(src, "Old", "It's \\ new")).toContain('name = "It\'s \\\\ new"')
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
    expect(rename(src, "Parent", "Root")).toContain('parent = "Root"')
  })

  it("leaves keys inside multi-line strings alone", () => {
    const src = `[[feature]]
name = "Old"
start = 2026-01-05
learning = """
feature = "Old"
"""
`
    expect(rename(src, "Old", "New")).toContain('learning = """\nfeature = "Old"\n"""')
  })

  it("handles CRLF line endings", () => {
    const src = PLAN.replaceAll("\n", "\r\n")
    const out = rename(src, "Canada · Cadrage", "X")
    expect(out).toBe(rename(PLAN, "Canada · Cadrage", "X").replaceAll("\n", "\r\n"))
  })

  it("changes nothing when the name is unknown", () => {
    expect(renameFeature(PLAN, "Nope", "X")).toEqual([])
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
