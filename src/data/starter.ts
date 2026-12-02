import { addWeeks, mondayOf } from "../model/week"
import type { Messages } from "../i18n"

/** The source a new plan opens on: where to find help, then one Feature
 *  running from this week to three weeks out, so the grid draws at once. */
export function starterPlan(
  today: Date | string,
  strings: Messages["starter"],
  keys: { complete: string; palette: string },
): string {
  const start = mondayOf(today)
  return `${strings.completeHint(keys.complete)}
${strings.paletteHint(keys.palette)}

[[feature]]
name = "${strings.featureName}"
start = ${start}
original = ${addWeeks(start, 3)}
`
}
