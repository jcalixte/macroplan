import { describe, it, expect } from "vitest"
import { parseMacroplan } from "./parse"
import { buildPlan } from "./plan"
import { rowTone, rowState, slipCause, trouble } from "./status"
import { SAMPLE_PLAN } from "../data/sample"

const plan = buildPlan(parseMacroplan(SAMPLE_PLAN), "2026-06-17")
const row = (name: string) => plan.rows.find((r) => r.name === name)!

describe("a Feature's state, as every view reads it", () => {
  it.each([
    ["Auth", "success", { kind: "delivered-on-time" }, null],
    ["Payments", "error", { kind: "delivered-late" }, null],
    ["Dashboard", "error", { kind: "status", level: "off-track" }, "off-track"],
    ["Search", "warning", { kind: "status", level: "at-risk" }, "at-risk"],
    ["Notifications", "success", { kind: "status", level: "on-track" }, null],
  ])("%s → %s, %o, trouble %s", (name, tone, state, t) => {
    expect(rowTone(row(name))).toBe(tone)
    expect(rowState(row(name))).toEqual(state)
    expect(trouble(row(name))).toBe(t)
  })

  it("reads a started Feature with no Status and no slip as in flight, in the neutral tone", () => {
    const r = { ...row("Notifications"), status: undefined, started: true, slip: undefined }
    expect(rowTone(r)).toBe("neutral")
    expect(rowState(r)).toEqual({ kind: "in-flight" })
  })

  it("reads a Feature with no Status that has not started yet as planned", () => {
    const r = { ...row("Notifications"), status: undefined, started: false, slip: undefined }
    expect(rowState(r)).toEqual({ kind: "planned" })
  })

  it("reads a Feature with no Status whose Forecast is past its estimate as slipping, by how much", () => {
    const r = { ...row("Notifications"), status: undefined, slip: { weeks: 2 } }
    expect(rowState(r)).toEqual({ kind: "slipping", weeks: 2 })
    expect(trouble(r)).toBeNull() // a slip is a fact, not a Status
  })

  it("names where a slip comes from: the cause, or overdue when it is the cause", () => {
    const base = { ...row("Notifications"), status: undefined }
    expect(slipCause({ ...base, slip: { weeks: 1, pushedBy: "Auth" } })).toEqual({
      kind: "pushed",
      by: "Auth",
    })
    expect(slipCause({ ...base, slip: { weeks: 1 } })).toEqual({ kind: "overdue" })
    expect(slipCause({ ...base, slip: { weeks: 1, breakdown: true } })).toEqual({
      kind: "breakdown",
    })
    expect(slipCause({ ...base, slip: undefined })).toBeNull()
    expect(slipCause({ ...row("Notifications"), slip: { weeks: 1 } })).toBeNull()
  })

  it("lets an authored Status speak over a slip", () => {
    const r = { ...row("Notifications"), slip: { weeks: 2, pushedBy: "Auth" } }
    expect(rowState(r)).toEqual({ kind: "status", level: "on-track" })
  })
})
