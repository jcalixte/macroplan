import type { RowState, SlipCause } from "../../model/status"
import type { StatusLevel } from "../../model/types"

const level: Record<StatusLevel, string> = {
  "on-track": "on track",
  "at-risk": "at risk",
  "off-track": "off track",
}

/** A Feature's state, as its chip and every view read it. */
export default {
  level,
  state: (s: RowState): string =>
    s.kind === "delivered-on-time"
      ? "delivered on time"
      : s.kind === "delivered-late"
        ? "delivered late"
        : s.kind === "status"
          ? level[s.level]
          : s.kind === "slipping"
            ? `slipping +${s.weeks}w`
            : s.kind === "in-flight"
              ? "in flight"
              : "planned",
  cause: (c: SlipCause): string =>
    c.kind === "pushed"
      ? `pushed by ${c.by}`
      : c.kind === "breakdown"
        ? "Steps planned past the estimate"
        : "overdue",
  /** Trouble hidden in a folded Feature or Step, e.g. "2 off track below". */
  below: (count: number, lvl: StatusLevel): string => `${count} ${level[lvl]} below`,
  outOfOrder: "Delivered before an earlier Step in its chain",
  /** A Feature's own judgements, as the grid's popovers and the sheet head them. */
  fields: {
    problem: "Problem",
    countermeasure: "Countermeasure",
    learning: "Learning",
    notStated: "Not stated",
    noneYet: "None yet",
  },
}
