import { describe, it, expect } from "vitest"
import { PlanParseError, parseMacroplan } from "./parse"
import { parseAsV3 } from "./legacy.testutil"

/** The lines `parse` blames for `source`'s error. */
function wrongLines(source: string, parse = parseMacroplan): number[] {
  try {
    parse(source)
  } catch (e) {
    if (e instanceof PlanParseError) return e.lines
    throw e
  }
  throw new Error("parsed without error")
}

const lines = (...rows: string[]) => rows.join("\n") + "\n"

describe("the lines a parse error points at", () => {
  it("names the line of a TOML syntax error, without the code excerpt", () => {
    const source = lines('title = "Plan"', "", "[[feature]]", 'name = "A"', "start =")
    expect(wrongLines(source)).toEqual([5])
    try {
      parseMacroplan(source)
    } catch (e) {
      expect((e as Error).message).not.toContain("\n")
    }
  })

  it("points at the offending key inside its block", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "original = 2026-06-29",
      "",
      "[[feature]]",
      'name = "B"',
      "start = 2026-06-01",
      'status = "late"',
      "original = 2026-06-29",
    )
    expect(wrongLines(source)).toEqual([9])
  })

  it("points at the block's header when the key is missing", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "original = 2026-06-29",
      "",
      "[[feature]]",
      'name = "B"',
      "start = 2026-06-01",
    )
    expect(wrongLines(source)).toEqual([6])
  })

  it("points at both blocks of a duplicate name", () => {
    const feature = ['name = "A"', "start = 2026-06-01", "original = 2026-06-29"]
    const source = lines("[[feature]]", ...feature, "", "[[feature]]", ...feature)
    expect(wrongLines(source)).toEqual([2, 7])
  })

  it("finds a Step by its Feature and name", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "",
      "[[step]]",
      'feature = "A"',
      'name = "One"',
      "weeks = 2",
      "",
      "[[step]]",
      'feature = "A"',
      'name = "Two"',
      "weeks = 2",
      'with = "One"',
      "start = 2026-06-08",
    )
    expect(wrongLines(source)).toEqual([14, 15])
  })

  it("points at a Status that disagrees with its texts", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "original = 2026-06-29",
      'status = "at-risk"',
      'problem = "late vendor"',
    )
    expect(wrongLines(source)).toEqual([5])
  })

  it("points at a plan-level key", () => {
    expect(wrongLines(lines('title = "P"', "macroplan_version = 99"))).toEqual([2])
    expect(wrongLines(lines("start = 2026-11-30", "end = 2026-03-01"))).toEqual([1, 2])
  })

  it("points at a misspelled block header", () => {
    expect(wrongLines(lines("[[brake]]", 'name = "Xmas"', "from = 2026-12-21"))).toEqual([1])
  })

  it("points at a Milestone's requires", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "original = 2026-06-29",
      "",
      "[[milestone]]",
      'name = "Launch"',
      "week = 2026-07-06",
      'requires = ["Nope"]',
    )
    expect(wrongLines(source)).toEqual([9])
  })

  it("finds a v3 child Feature among the [[feature]] blocks", () => {
    const source = lines(
      "[[feature]]",
      'name = "Parent"',
      "",
      "[[feature]]",
      'name = "Child"',
      'parent = "Parent"',
      "start = 2026-06-01",
    )
    // parseAsV3 adds a `macroplan_version` line on top.
    expect(wrongLines(source, parseAsV3)).toEqual([5])
  })

  it("skips headers and keys inside multi-line strings", () => {
    const source = lines(
      "[[feature]]",
      'name = "A"',
      "start = 2026-06-01",
      "original = 2026-06-29",
      'learning = """',
      "[[feature]]",
      "start = later",
      '"""',
      "",
      "[[feature]]",
      'name = "B"',
      "start = 2026-06-01",
      'status = "late"',
      "original = 2026-06-29",
    )
    expect(wrongLines(source)).toEqual([13])
  })
})
