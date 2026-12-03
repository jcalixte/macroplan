import type { Band, Break, MilestoneLine, Plan } from "./types"
import { weekRange } from "./week"

/** A band's Area label exactly as in `plan.bands`, or `null` for the band of
 *  Features with no Area. */
export type AreaKey = string | null

const keyOf = (b: Band): AreaKey => b.area ?? null
const fold = (name: string) => name.trim().toLowerCase()

/** The chosen Areas' slice of the Plan, kept in plan order and narrowed to the
 *  Weeks their rows and kept Milestones span, titled _Plan · label_. `null`
 *  when no key names a band. */
export function areasPlan(plan: Plan, keys: readonly AreaKey[], label: string): Plan | null {
  const kept = plan.bands.filter((b) => keys.includes(keyOf(b)))
  if (!kept.length) return null

  const rows = kept.flatMap((b) => plan.rows.slice(b.start, b.start + b.span))
  let start = 0
  const bands: Band[] = kept.map((b) => {
    const band: Band = { ...(b.area != null && { area: b.area }), start, span: b.span }
    start += b.span
    return band
  })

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
    title: `${plan.title} · ${label}`,
    weeks,
    rows,
    bands,
    milestones,
    breaks,
    nowWeek: plan.nowWeek,
    nowInRange: plan.nowWeek >= first && plan.nowWeek <= last,
  }
}

/** One Area's slice of the Plan. `null` when no band carries that Area. */
export function areaPlan(plan: Plan, area: string): Plan | null {
  return areasPlan(plan, [area], area)
}

/** The bands that names typed by hand (or carried in a URL) point at, in plan
 *  order: matched ignoring case and surrounding space, an empty name standing
 *  for the Features with no Area. Names matching no band are dropped. */
export function matchAreas(plan: Plan, names: readonly string[]): AreaKey[] {
  const wanted = new Set(names.map(fold))
  return plan.bands.map(keyOf).filter((k) => wanted.has(k === null ? "" : fold(k)))
}
