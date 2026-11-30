import type { Break, MilestoneLine, Plan } from "./types"
import { weekRange } from "./week"

/** One Area's slice of the Plan, narrowed to the Weeks its rows and kept
 *  Milestones span. `null` when no band carries that Area. */
export function areaPlan(plan: Plan, area: string): Plan | null {
  const band = plan.bands.find((b) => b.area === area)
  if (!band) return null

  const rows = plan.rows.slice(band.start, band.start + band.span)
  const ids = new Set(rows.map((r) => r.id))
  const own = (names: string[]) => names.filter((n) => ids.has(n))

  const milestones: MilestoneLine[] = plan.milestones
    .filter((m) => own(m.requires).length > 0)
    .map((m) => ({ ...m, requires: own(m.requires), unmet: own(m.unmet) }))

  // Same inputs as buildPlan for these rows: start, bar end, every marker, plus kept Milestones.
  const spanWeeks = [
    ...rows.flatMap((r) => [r.startWeek, r.barEndWeek, ...r.markers.map((mk) => mk.week)]),
    ...milestones.map((m) => m.week),
  ]
  const first = spanWeeks.reduce((a, b) => (b < a ? b : a))
  const last = spanWeeks.reduce((a, b) => (b > a ? b : a))
  const weeks = weekRange(first, last)

  const breaks: Break[] = plan.breaks
    .filter((b) => b.from <= last && b.to >= first)
    .map((b) => ({ ...b, from: b.from < first ? first : b.from, to: b.to > last ? last : b.to }))

  return {
    title: `${plan.title} · ${area}`,
    weeks,
    rows,
    bands: [{ area, start: 0, span: rows.length }],
    milestones,
    breaks,
    nowWeek: plan.nowWeek,
    nowInRange: plan.nowWeek >= first && plan.nowWeek <= last,
  }
}
