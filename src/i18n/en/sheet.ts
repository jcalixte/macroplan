import { plural } from "../widen"

/** The Feature sheet: everything about one Feature in one place. */
export default {
  close: "Close",
  inParent: (parent: string) => `in ${parent}`,
  reestimated: (n: number) => `re-estimated ${n} ${plural("en", n, "time", "times")}`,
  timeline: "Timeline",
  gap: (weeks: number) => `+${weeks} wk`,
  marker: {
    start: "Start",
    original: "Original estimate",
    reestimate: (n: number) => `Re-estimate ${n}`,
    "delivered-on-time": "Delivered on time",
    "delivered-late": "Delivered late",
    forecast: "Forecast",
  },
  requiredBy: "Required by",
  met: "met",
  unmet: "unmet",
  noTroubleBelow: (n: number) => `${n} ${plural("en", n, "Step", "Steps")}, none in trouble`,
}
