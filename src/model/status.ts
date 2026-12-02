import type { FeatureRow, StatusLevel } from "./types"

export type Tone = "success" | "warning" | "error" | "neutral"

/** The colour a Feature's bar, border and chip take. */
export function rowTone(row: FeatureRow): Tone {
  if (row.delivered) return row.onTime ? "success" : "error"
  if (row.status === "on-track") return "success"
  if (row.status === "at-risk") return "warning"
  if (row.status === "off-track") return "error"
  return "neutral"
}

/** An in-flight Feature in trouble — the andon a reviewer scans for. Delivered
 *  Features drop their Status, so they are never in trouble. */
export function trouble(row: FeatureRow): "at-risk" | "off-track" | null {
  if (row.delivered) return null
  return row.status === "at-risk" || row.status === "off-track" ? row.status : null
}

/** Where an unjudged slip comes from: the cause it was pushed by, the
 *  breakdown when a Feature's Steps were planned past its promise, or overdue
 *  when the Feature is the cause itself. Null when the chip is not a slip — an
 *  authored Status speaks for itself. */
export type SlipCause = { kind: "pushed"; by: string } | { kind: "breakdown" } | { kind: "overdue" }

export function slipCause(row: FeatureRow): SlipCause | null {
  if (row.delivered || row.status || !row.slip) return null
  if (row.slip.pushedBy) return { kind: "pushed", by: row.slip.pushedBy }
  return row.slip.breakdown ? { kind: "breakdown" } : { kind: "overdue" }
}

/** The Feature's state, as its chip reads it; the words are the reader's language's. */
export type RowState =
  | { kind: "delivered-on-time" | "delivered-late" | "in-flight" | "planned" }
  | { kind: "status"; level: StatusLevel }
  | { kind: "slipping"; weeks: number }

export function rowState(row: FeatureRow): RowState {
  if (row.delivered) return { kind: row.onTime ? "delivered-on-time" : "delivered-late" }
  if (row.status) return { kind: "status", level: row.status }
  if (row.slip) return { kind: "slipping", weeks: row.slip.weeks }
  return { kind: row.started ? "in-flight" : "planned" }
}
