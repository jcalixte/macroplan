import { describe, it, expect } from "vitest"
import { starterPlan } from "./starter"
import { parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import en from "../i18n/en/starter"
import fr from "../i18n/fr/starter"

const TODAY = "2026-12-02" // a Wednesday: the week starts Monday 2026-11-30
const KEYS = { complete: "Ctrl+Space", palette: "Ctrl+K" }

describe("starterPlan", () => {
  it("dates the feature from this week's Monday to three weeks later", () => {
    const src = starterPlan(TODAY, en, KEYS)
    expect(src).toContain("start = 2026-11-30")
    expect(src).toContain("original = 2026-12-21")
  })

  it("parses and builds into one Feature in both languages", () => {
    for (const strings of [en, fr]) {
      const rows = buildPlan(parseMacroplan(starterPlan(TODAY, strings, KEYS)), TODAY).rows
      expect(rows).toHaveLength(1)
      expect(rows[0].name).toBe(strings.featureName)
    }
  })

  it("names the keys it is given, in comments above the feature", () => {
    const src = starterPlan(TODAY, en, { complete: "⌥+Space", palette: "⌘+K" })
    expect(src).toContain("⌥+Space")
    expect(src).toContain("⌘+K")
    const head = src.slice(0, src.indexOf("[[feature]]")).split("\n")
    expect(head.every((l) => l === "" || l.startsWith("#"))).toBe(true)
  })
})
