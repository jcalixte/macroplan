import type { Plan } from "./types"
import { FORMAT_VERSION } from "./parse"

/** An A3 Problem or Countermeasure is one line. Past this, the grid cell clamps
 *  it and the reader has to open the popover to finish the sentence. */
export const ONE_LINE = 80

const FIELDS = ["problem", "countermeasure", "learning"] as const

/** A text past one line: which Feature, which TOML key, how long, and the limit.
 *  Data only: the editor words it in the reader's language. */
export interface LongTextHint {
  id: string
  field: (typeof FIELDS)[number]
  length: number
  limit: number
}

/** Which format version the plan is read as, when it isn't a pinned latest. */
export type VersionHint =
  | { kind: "undeclared"; latest: number }
  | { kind: "older"; declared: number; latest: number }

/** Non-blocking advice on a plan that parses: never stops it from rendering. */
export function longTextHints(plan: Plan): LongTextHint[] {
  const hints: LongTextHint[] = []
  for (const row of plan.rows) {
    for (const field of FIELDS) {
      const length = row[field]?.length ?? 0
      if (length > ONE_LINE) hints.push({ id: row.id, field, length, limit: ONE_LINE })
    }
  }
  return hints
}

/** Say which format version the plan is read as, when the file doesn't pin the
 *  latest: an absent marker silently means the current version, and an older
 *  one switches off what came after it. */
export function versionHint(declared: number | undefined): VersionHint | null {
  if (declared == null) return { kind: "undeclared", latest: FORMAT_VERSION }
  if (declared < FORMAT_VERSION) return { kind: "older", declared, latest: FORMAT_VERSION }
  return null
}
