import type { FeatureRow, MarkerKind, Plan } from "./types"
import type { WeekId } from "./week"
import { troubleBelow, type TroubleBelow } from "./plan"

export interface TimelineFact {
  kind: "start" | MarkerKind
  week: WeekId
  /** Which Re-estimate this is, counting from 1; only on a Re-estimate. */
  n?: number
}

export interface MilestoneFact {
  name: string
  week: WeekId
  met: boolean
}

/** One Feature or Step (looked up by id), gathered for reading in one place: what the grid spreads over
 *  a row, a hover title and a far-right column. */
export interface FeatureFacts {
  row: FeatureRow
  timeline: TimelineFact[]
  milestones: MilestoneFact[]
  troubleBelow?: TroubleBelow
}

export function featureFacts(plan: Plan, id: string): FeatureFacts | undefined {
  const row = plan.rows.find((r) => r.id === id)
  if (!row) return undefined

  let n = 0
  const marks = [...row.markers]
    .sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0))
    .map(
      (m): TimelineFact =>
        m.kind === "reestimate"
          ? { kind: m.kind, week: m.week, n: ++n }
          : { kind: m.kind, week: m.week },
    )

  return {
    row,
    timeline: [{ kind: "start", week: row.startWeek }, ...marks],
    milestones: plan.milestones
      .filter((m) => m.requires.includes(id))
      .map((m) => ({ name: m.name, week: m.week, met: !m.unmet.includes(id) })),
    troubleBelow: troubleBelow(plan.rows).get(id),
  }
}
