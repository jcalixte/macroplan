import { describe, it, expect } from "vitest"
import { parseMacroplan } from "./parse"
import { buildPlan } from "./plan"
import { rowTone, slipCause, stateWord, trouble } from "./status"
import { SAMPLE_PLAN } from "../data/sample"

const plan = buildPlan(parseMacroplan(SAMPLE_PLAN), "2026-06-17")
const row = (name: string) => plan.rows.find((r) => r.name === name)!

describe("a Feature's state, as every view reads it", () => {
  it.each([
    ["Auth", "success", "delivered on time", null],
    ["Payments", "error", "delivered late", null],
    ["Dashboard", "error", "off track", "off-track"],
    ["Search", "warning", "at risk", "at-risk"],
    ["Notifications", "success", "on track", null],
  ])("%s → %s, “%s”, trouble %s", (name, tone, word, t) => {
    expect(rowTone(row(name))).toBe(tone)
    expect(stateWord(row(name))).toBe(word)
    expect(trouble(row(name))).toBe(t)
  })

  it("reads a started Feature with no Status and no slip as in flight, in the neutral tone", () => {
    const r = { ...row("Notifications"), status: undefined, started: true, slip: undefined }
    expect(rowTone(r)).toBe("neutral")
    expect(stateWord(r)).toBe("in flight")
  })

  it("reads a Feature with no Status that has not started yet as planned", () => {
    const r = { ...row("Notifications"), status: undefined, started: false, slip: undefined }
    expect(stateWord(r)).toBe("planned")
  })

  it("reads a Feature with no Status whose Forecast is past its estimate as slipping, by how much", () => {
    const r = { ...row("Notifications"), status: undefined, slip: { weeks: 2 } }
    expect(stateWord(r)).toBe("slipping +2w")
    expect(trouble(r)).toBeNull() // a slip is a fact, not a Status
  })

  it("names where a slip comes from: the cause, or overdue when it is the cause", () => {
    const base = { ...row("Notifications"), status: undefined }
    expect(slipCause({ ...base, slip: { weeks: 1, pushedBy: "Auth" } })).toBe("pushed by Auth")
    expect(slipCause({ ...base, slip: { weeks: 1 } })).toBe("overdue")
    expect(slipCause({ ...base, slip: undefined })).toBeNull()
    expect(slipCause({ ...row("Notifications"), slip: { weeks: 1 } })).toBeNull()
  })

  it("lets an authored Status speak over a slip", () => {
    const r = { ...row("Notifications"), slip: { weeks: 2, pushedBy: "Auth" } }
    expect(stateWord(r)).toBe("on track")
  })
})
