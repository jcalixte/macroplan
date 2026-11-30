import { describe, it, expect } from "vitest"
import { longTextHints, ONE_LINE, versionHint } from "./hints"
import { FORMAT_VERSION } from "./parse"
import type { FeatureRow, Plan } from "./types"

function planWith(rows: Partial<FeatureRow>[]): Plan {
  return { rows: rows as FeatureRow[] } as Plan
}

describe("longTextHints", () => {
  it("says nothing when every text fits on one line", () => {
    const fits = "x".repeat(ONE_LINE)
    expect(
      longTextHints(planWith([{ id: "A", name: "A", problem: fits, countermeasure: fits }])),
    ).toEqual([])
  })

  it("names the Feature, the field and the length of each long text", () => {
    const long = "x".repeat(ONE_LINE + 12)
    expect(
      longTextHints(
        planWith([
          { id: "Search", problem: long },
          { id: "Auth", learning: long },
        ]),
      ),
    ).toEqual([
      { id: "Search", field: "problem", length: 92, limit: 80 },
      { id: "Auth", field: "learning", length: 92, limit: 80 },
    ])
  })
})

describe("versionHint", () => {
  it("says the latest version is served when the file declares none", () => {
    expect(versionHint(undefined)).toEqual({ kind: "undeclared", latest: FORMAT_VERSION })
  })

  it("names the older version a file pins", () => {
    expect(versionHint(2)).toEqual({ kind: "older", declared: 2, latest: FORMAT_VERSION })
  })

  it("says nothing when the file pins the latest", () => {
    expect(versionHint(FORMAT_VERSION)).toBeNull()
  })
})
