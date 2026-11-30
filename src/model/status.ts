import type { FeatureRow } from "./types"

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

/** Where an unjudged slip comes from, in words: the cause it was pushed by, or
 *  "overdue" when the Feature is the cause itself. Null when the chip is not
 *  a slip — an authored Status speaks for itself. */
export function slipCause(row: FeatureRow): string | null {
  if (row.delivered || row.status || !row.slip) return null
  return row.slip.pushedBy ? `pushed by ${row.slip.pushedBy}` : "overdue"
}

/** The Feature's state in words, as its chip reads. */
export function stateWord(row: FeatureRow): string {
  if (row.delivered) return row.onTime ? "delivered on time" : "delivered late"
  if (row.status) return row.status.replace("-", " ")
  if (row.slip) return `slipping +${row.slip.weeks}w`
  return row.started ? "in flight" : "planned"
}
