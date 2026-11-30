import type { Break, MilestoneLine, Plan } from "./types"
import { weekRange } from "./week"

/** One Area's slice of the Plan, narrowed to the Weeks its rows and kept
 *  Milestones span. `null` when no band carries that Area. */
export function areaPlan(plan: Plan, area: string): Plan | null {
  const band = plan.bands.find((b) => b.area === area)
  if (!band) return null

  const rows = plan.rows.slice(band.start, band.start + band.span)
  const features = new Set(rows.filter((r) => r.kind === "feature").map((r) => r.name))
  const own = (names: string[]) => names.filter((n) => features.has(n))

  const milestones: MilestoneLine[] = plan.milestones
    .filter((m) => own(m.requires).length > 0)
    .map((m) => ({ ...m, requires: own(m.requires), unmet: own(m.unmet) }))

  const first = rows.reduce((w, r) => (r.startWeek < w ? r.startWeek : w), rows[0].startWeek)
  const last = [...rows.map((r) => r.barEndWeek), ...milestones.map((m) => m.week)].reduce((a, b) =>
    b > a ? b : a,
  )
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
