import * as v from "valibot"
import { parse as parseToml } from "smol-toml"
import { mondayOf, toYmd } from "./week"
import { locate, type Spot } from "./locate"
import type { RawFeature, RawPlan, StatusLevel } from "./types"

/** Thrown for any malformed source — message is safe to show the author. */
export class PlanParseError extends Error {
  /** What the error is about, in the parsed document. */
  readonly at: Spot | readonly Spot[]
  /** The 1-based source lines to fix, filled in by `parseMacroplan`. */
  lines: number[] = []
  constructor(message: string, at: Spot | readonly Spot[] = []) {
    super(message)
    this.name = "PlanParseError"
    this.at = at
  }
}

// Spots for the blocks and keys an error is about (see ./locate).
const top = (...keys: string[]): Spot => ({ top: keys })
const nth = (block: string, i: number, ...keys: string[]): Spot => ({ block, which: i, keys })
const allOf = (block: string, ...keys: string[]): Spot => ({ block, which: () => true, keys })
const featureNamed = (name: string, ...keys: string[]): Spot => ({
  block: "feature",
  which: (b) => b.name === name,
  keys,
})
const stepWithId = (id: string, ...keys: string[]): Spot => ({
  block: "step",
  which: (b) => typeof b.feature === "string" && stepId(b.feature, String(b.name)) === id,
  keys,
})
/** The block `f` was read from — mirrors `labelOf`. */
const spotOf = (f: RawFeature, version: number, ...keys: string[]): Spot =>
  f.kind === "step" && version >= 4 ? stepWithId(f.id, ...keys) : featureNamed(f.name, ...keys)

const STATUSES = ["on-track", "at-risk", "off-track"] as const satisfies readonly StatusLevel[]

// ── Field schemas ──────────────────────────────────────────────────────────
// A TOML date (smol-toml returns a Date subclass) or a yyyy-mm-dd string,
// normalized to yyyy-mm-dd via `toYmd`.
const Ymd = v.pipe(
  v.union([v.date(), v.string()], "must be a date (e.g. 2026-06-01)"),
  v.transform((value: string | Date) => toYmd(value)),
)

const Status = v.picklist(STATUSES, `must be one of ${STATUSES.join(", ")}`)

const Name = v.pipe(v.string("is required"), v.nonEmpty("is required"))

// An Area name. Surrounding whitespace is invisible in the source, so it is
// trimmed before the emptiness check — `area = " "` is as empty as `area = ""`.
const Area = v.pipe(
  v.string("must be a string"),
  v.transform((a: string) => a.trim()),
  v.nonEmpty("must not be empty — omit the key for an ungrouped Feature"),
)

// A Duration: a whole number of Weeks, at least one.
// A Problem or Countermeasure: free text, but never blank — an empty
// `countermeasure` must not pass for one on an at-risk Feature.
const Text = v.pipe(
  v.string("must be a string"),
  v.transform((t: string) => t.trim()),
  v.nonEmpty("must not be empty — omit the key instead"),
)

const Weeks = v.pipe(
  v.number("must be a whole number of weeks"),
  v.integer("must be a whole number of weeks"),
  v.minValue(1, "must be at least 1 week"),
)

// Which of these keys a block may carry depends on its place in the tree —
// that is checked after every block is read, by `validateNesting`.
const FeatureSchema = v.object({
  name: Name,
  start: v.optional(Ymd),
  original: v.optional(Ymd),
  reestimates: v.optional(v.array(Ymd, "must be a list of dates"), []),
  parent: v.optional(v.pipe(v.string("must be a feature name"), v.nonEmpty("must not be empty"))),
  weeks: v.optional(Weeks),
  reestimate_weeks: v.optional(v.array(Weeks, "must be a list of whole numbers of weeks"), []),
  delivered: v.optional(Ymd),
  learning: v.optional(v.string()),
  status: v.optional(Status),
  problem: v.optional(Text),
  countermeasure: v.optional(Text),
  note: v.optional(v.string()), // v1/v2 only — read as the Problem (ADR-0005)
  area: v.optional(Area),
})

// A Step is a Feature's piece, sized by a Duration. `original`, `reestimates`
// and `area` are not read here: their presence is an error with a pointer.
const StepSchema = v.object({
  name: Name,
  feature: v.pipe(v.string("must be a Feature name"), v.nonEmpty("is required")),
  parent: v.optional(v.pipe(v.string("must be a Step name"), v.nonEmpty("must not be empty"))),
  weeks: v.optional(Weeks),
  reestimate_weeks: v.optional(v.array(Weeks, "must be a list of whole numbers of weeks"), []),
  start: v.optional(Ymd),
  with: v.optional(v.pipe(v.string("must be a Step name"), v.nonEmpty("must not be empty"))),
  delivered: v.optional(Ymd),
  learning: v.optional(v.string()),
  status: v.optional(Status),
  problem: v.optional(Text),
  countermeasure: v.optional(Text),
})

const MilestoneSchema = v.object({
  name: Name,
  week: Ymd,
  requires: v.optional(
    v.array(v.string("must be a feature name"), "must be a list of feature names"),
    [],
  ),
})

const BreakSchema = v.object({
  name: Name,
  from: Ymd,
  to: v.optional(Ymd),
})

/** The Macroplan format version this build understands (see docs/format.md).
 *  Files may declare `macroplan_version`; a newer version is rejected rather
 *  than silently mis-rendered against a schema we don't know. */
export const FORMAT_VERSION = 5

/** The id of a Step: its Feature's name and its own, so Steps of different
 *  Features may share a name. A Feature's id is its name. */
export function stepId(feature: string, name: string): string {
  return `${feature} › ${name}`
}

/** Parse + validate a Macroplan TOML source into the raw model. Every
 *  PlanParseError it throws carries the source `lines` to fix. */
export function parseMacroplan(source: string): RawPlan {
  let data: Record<string, unknown>
  try {
    data = parseToml(source) as Record<string, unknown>
  } catch (e) {
    throw tomlError(e)
  }
  try {
    return readPlan(data)
  } catch (e) {
    if (e instanceof PlanParseError) e.lines = locate(source, data, e.at)
    throw e
  }
}

/** smol-toml's message ends with a code excerpt; the editor marks the line
 *  instead, so keep the sentence. */
function tomlError(e: unknown): PlanParseError {
  const message = e instanceof Error ? e.message : String(e)
  const line = (e as { line?: unknown }).line
  const error = new PlanParseError(message.split(/\n\s*\n/)[0])
  if (typeof line === "number") error.lines = [line]
  return error
}

function readPlan(data: Record<string, unknown>): RawPlan {
  const version = checkVersion(data.macroplan_version)
  const effective = version ?? FORMAT_VERSION
  rejectUnknownBlocks(data)

  const featureBlocks = asBlocks(data.feature, "feature")
  const stepBlocks = asBlocks(data.step, "step")
  if (stepBlocks.length && effective < 4) {
    throw new PlanParseError(
      "`[[step]]` needs macroplan_version = 4 — raise the version or remove the blocks",
      [top("macroplan_version"), allOf("step")],
    )
  }

  const parsed = featureBlocks.map((f, i) =>
    readTexts(
      check(FeatureSchema, f, blockWhere("feature", f, i), nth("feature", i)),
      effective,
      i,
    ),
  )
  requireUniqueFeatureNames(parsed)
  const features =
    effective >= 4
      ? [...readFeaturesV4(parsed), ...readSteps(stepBlocks, parsed)]
      : legacyToSteps(parsed)
  requireUniqueStepNames(features)
  requireUniqueIds(features)
  validateNesting(features, version)
  validateTrouble(features, effective)
  if (effective < 5) liftAnchorStarts(features)

  const start =
    data.start != null ? check(Ymd, data.start, "plan", top("start"), "start") : undefined
  const end = data.end != null ? check(Ymd, data.end, "plan", top("end"), "end") : undefined
  if (start != null && end != null && mondayOf(end) < mondayOf(start)) {
    throw new PlanParseError("plan: `end` is before `start`", top("start", "end"))
  }

  const featureNames = new Set(parsed.map((f) => f.name))
  return {
    title: data.title != null ? String(data.title) : "Untitled Macroplan",
    version,
    start,
    end,
    features,
    milestones: asBlocks(data.milestone, "milestone").map((m, i) => {
      const where = blockWhere("milestone", m, i)
      const milestone = check(MilestoneSchema, m, where, nth("milestone", i))
      if (effective >= 4) {
        for (const name of milestone.requires) {
          if (!featureNames.has(name)) {
            throw new PlanParseError(
              `${where}: \`requires\` "${name}" names no Feature — a Milestone requires Features, not Steps`,
              nth("milestone", i, "requires"),
            )
          }
        }
        return milestone
      }
      const idOf = new Map(features.map((f) => [f.name, f.id]))
      return { ...milestone, requires: milestone.requires.map((n) => idOf.get(n) ?? n) }
    }),
    breaks: asBlocks(data.break, "break").map((u, i) => {
      const where = blockWhere("break", u, i)
      const period = check(BreakSchema, u, where, nth("break", i))
      if (period.to != null && mondayOf(period.to) < mondayOf(period.from)) {
        throw new PlanParseError(
          `${where}: \`to\` is before \`from\``,
          nth("break", i, "from", "to"),
        )
      }
      return period
    }),
  }
}

type ParsedFeature = v.InferOutput<typeof FeatureSchema>
type TextFeature = Omit<RawFeature, "id" | "kind">

/** v4: a `[[feature]]` is always a Feature — it is dated, never sized, and
 *  never nests; a Step is its own block. */
function readFeaturesV4(features: readonly TextFeature[]): RawFeature[] {
  const byName = new Map(features.map((f) => [f.name, f]))
  const rootNameOf = (f: TextFeature): string => {
    const seen = new Set<string>()
    let node = f
    while (node.parent != null && !seen.has(node.name)) {
      seen.add(node.name)
      const up = byName.get(node.parent)
      if (!up) return node.parent
      node = up
    }
    return node.name
  }
  return features.map((f, i) => {
    const where = `feature "${f.name}"`
    if (f.parent != null) {
      throw new PlanParseError(
        `${where}: \`parent\` is gone in macroplan_version 4 — write this block as [[step]] ` +
          `with feature = "${rootNameOf(f)}", or declare macroplan_version = 3 ` +
          `(a file without macroplan_version is read as ${FORMAT_VERSION})`,
        nth("feature", i, "parent"),
      )
    }
    if (f.weeks != null || f.reestimateWeeks.length) {
      throw new PlanParseError(
        `${where}: a Feature is dated, never sized in weeks — use \`original\` / \`reestimates\``,
        nth("feature", i, "weeks", "reestimate_weeks"),
      )
    }
    return { ...f, id: f.name, kind: "feature" }
  })
}

/** v4: read every `[[step]]` onto the raw model. A Step's parent is another
 *  Step of the same Feature, or — when absent — the Feature itself. */
function readSteps(blocks: readonly unknown[], features: readonly TextFeature[]): RawFeature[] {
  const featureNames = new Set(features.map((f) => f.name))
  const steps = blocks.map((b, i) => {
    const raw = b as Record<string, unknown>
    const label =
      typeof raw.feature === "string" && raw.name != null && raw.name !== ""
        ? `step "${stepId(raw.feature, String(raw.name))}"`
        : blockWhere("step", b, i)
    const s = check(StepSchema, b, label, nth("step", i))
    const where = `step "${stepId(s.feature, s.name)}"`
    if (!featureNames.has(s.feature)) {
      throw new PlanParseError(
        `${where}: \`feature\` "${s.feature}" names no Feature`,
        nth("step", i, "feature"),
      )
    }
    if (raw.original != null) {
      throw new PlanParseError(
        `${where}: a Step plans its Duration — use \`weeks\`, not \`original\``,
        nth("step", i, "original"),
      )
    }
    if (raw.reestimates != null) {
      throw new PlanParseError(
        `${where}: a Step re-estimates its Duration — use \`reestimate_weeks\`, not \`reestimates\``,
        nth("step", i, "reestimates"),
      )
    }
    if (raw.note != null) {
      throw new PlanParseError(
        `${where}: \`note\` is gone — write the \`problem\``,
        nth("step", i, "note"),
      )
    }
    if (raw.area != null) {
      throw new PlanParseError(
        `${where}: a Step sits in its Feature's Area — remove \`area\``,
        nth("step", i, "area"),
      )
    }
    const { feature, reestimate_weeks, parent, with: withName, ...rest } = s
    return {
      step: {
        ...rest,
        id: stepId(feature, s.name),
        kind: "step" as const,
        reestimates: [],
        reestimateWeeks: reestimate_weeks,
        parent: parent != null ? stepId(feature, parent) : feature,
        with: withName != null ? stepId(feature, withName) : undefined,
      } satisfies RawFeature,
      feature,
      parentName: parent,
      withName,
    }
  })

  const ids = new Set(steps.map((s) => s.step.id))
  for (const [i, { step, feature, parentName, withName }] of steps.entries()) {
    const where = `step "${step.id}"`
    if (withName != null) {
      if (withName === step.name) {
        throw new PlanParseError(`${where}: \`with\` names the Step itself`, nth("step", i, "with"))
      }
      if (!ids.has(step.with!)) {
        throw new PlanParseError(
          `${where}: \`with\` "${withName}" names no Step of "${feature}"`,
          nth("step", i, "with"),
        )
      }
    }
    if (parentName == null) continue
    if (parentName === step.name) {
      throw new PlanParseError(
        `${where}: \`parent\` names the Step itself`,
        nth("step", i, "parent"),
      )
    }
    if (!ids.has(step.parent!)) {
      throw new PlanParseError(
        `${where}: \`parent\` "${parentName}" names no Step of "${feature}"`,
        nth("step", i, "parent"),
      )
    }
  }
  return steps.map((s) => s.step)
}

/** v2/v3: a `[[feature]]` with a `parent` is a Step of the top-level Feature at
 *  the root of its chain, and its `parent` becomes that item's id. Dangling and
 *  cyclic parents are left for `validateNesting` to report. */
function legacyToSteps(features: readonly TextFeature[]): RawFeature[] {
  const byName = new Map(features.map((f) => [f.name, f]))
  const rootOf = (f: TextFeature): string => {
    const seen = new Set<string>()
    let node = f
    while (node.parent != null && !seen.has(node.name)) {
      seen.add(node.name)
      const up = byName.get(node.parent)
      if (!up) break
      node = up
    }
    return node.name
  }
  const idOf = (f: TextFeature) => (f.parent == null ? f.name : stepId(rootOf(f), f.name))
  return features.map((f) => ({
    ...f,
    id: idOf(f),
    kind: f.parent == null ? "feature" : "step",
    parent:
      f.parent == null ? undefined : byName.has(f.parent) ? idOf(byName.get(f.parent)!) : f.parent,
  }))
}

/** A Feature named "A › B" has the id of Step "B" of "A": reject the clash. */
function requireUniqueIds(features: readonly RawFeature[]): void {
  const seen = new Map<string, RawFeature>()
  for (const f of features) {
    const other = seen.get(f.id)
    if (other) {
      const [feature, step] = other.kind === "feature" ? [other, f] : [f, other]
      const owner = step.id.slice(0, step.id.length - step.name.length - " › ".length)
      throw new PlanParseError(
        `feature "${feature.name}": its name collides with Step "${step.name}" of "${owner}" — rename one`,
        [featureNamed(feature.name, "name"), stepWithId(step.id, "name")],
      )
    }
    seen.set(f.id, f)
  }
}

/** Step names are unique within their Feature, at any depth. */
function requireUniqueStepNames(features: readonly RawFeature[]): void {
  const seen = new Set<string>()
  for (const f of features) {
    if (f.kind !== "step") continue
    if (seen.has(f.id)) {
      const feature = f.id.slice(0, f.id.length - f.name.length - " › ".length)
      throw new PlanParseError(
        `duplicate step name "${f.name}" in "${feature}"`,
        stepWithId(f.id, "name"),
      )
    }
    seen.add(f.id)
  }
}

/** Map a block onto the raw model, reconciling the in-flight texts with the
 *  file's version (ADR-0005): v3 has `problem` and `countermeasure`; v1/v2
 *  had a single `note`, which is read as the Problem. */
function readTexts(f: ParsedFeature, version: number, i: number): TextFeature {
  const { reestimate_weeks, note, ...rest } = f
  const where = `feature "${f.name}"`
  if (version < 3) {
    for (const key of ["problem", "countermeasure"] as const) {
      if (f[key] != null) {
        throw new PlanParseError(
          `${where}: \`${key}\` needs macroplan_version = 3 — raise the version or remove the marker`,
          [top("macroplan_version"), nth("feature", i, key)],
        )
      }
    }
    const problem = note?.trim() || undefined
    return { ...rest, problem, reestimateWeeks: reestimate_weeks }
  }
  if (note != null) {
    throw new PlanParseError(
      `${where}: \`note\` was replaced in macroplan_version 3 — write the \`problem\` ` +
        `(and a \`countermeasure\` when at-risk), or declare macroplan_version = 2`,
      nth("feature", i, "note"),
    )
  }
  return { ...rest, reestimateWeeks: reestimate_weeks }
}

/**
 * In a v3 file the texts must agree with the Status they belong to (CONTEXT.md,
 * Status): at-risk means in trouble *with* a Countermeasure, off-track means
 * *without* one, and on-track carries neither text. A delivered Feature has
 * dropped all three, so it is not checked — recording a Delivery never forces
 * a cleanup. A parent is delivered once every child is.
 */
function validateTrouble(features: readonly RawFeature[], version: number): void {
  if (version < 3) return
  const children = new Map<string, RawFeature[]>()
  for (const f of features) {
    if (f.parent != null) children.set(f.parent, [...(children.get(f.parent) ?? []), f])
  }
  const delivered = (f: RawFeature): boolean => {
    const kids = children.get(f.id)
    return kids ? kids.every(delivered) : f.delivered != null
  }

  for (const f of features) {
    if (delivered(f)) continue
    const noun = f.kind === "step" && version >= 4 ? "Step" : "Feature"
    const fail = (msg: string, ...keys: string[]) => {
      throw new PlanParseError(`${labelOf(f, version)}: ${msg}`, spotOf(f, version, ...keys))
    }
    const inTrouble = f.status === "at-risk" || f.status === "off-track"
    if (f.problem != null && !inTrouble) {
      fail(
        `\`problem\` needs \`status\` at-risk or off-track — an on-track ${noun} carries no Problem`,
        "problem",
        "status",
      )
    }
    if (f.status === "at-risk" && f.countermeasure == null) {
      fail(`an at-risk ${noun} needs a \`countermeasure\` — without one it is off-track`, "status")
    }
    if (f.status === "off-track" && f.countermeasure != null) {
      fail(
        `an off-track ${noun} has no Countermeasure — mark it at-risk, or remove \`countermeasure\``,
        "status",
        "countermeasure",
      )
    }
    if (f.countermeasure != null && f.status !== "at-risk") {
      fail('`countermeasure` needs `status = "at-risk"`', "countermeasure", "status")
    }
  }
}

/** `feature "Payments"`, or `step "Payments › API"` from v4 on. */
function labelOf(f: RawFeature, version: number): string {
  return f.kind === "step" && version >= 4 ? `step "${f.id}"` : `feature "${f.name}"`
}

const BLOCKS = ["feature", "step", "milestone", "break"]

const DERIVED_ON_STEP = ["start", "original", "delivered", "weeks"] as const
const DERIVED_ON_FEATURE = ["delivered", "weeks"] as const
const DERIVED_ON_FEATURE_V4 = ["start", ...DERIVED_ON_FEATURE] as const

/** A misspelled block header (`[[brake]]`) would otherwise vanish without a
 *  trace — the whole block is just an unknown key. Unknown scalar keys are
 *  still tolerated (docs/format.md, "Unknown keys"). */
function rejectUnknownBlocks(data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) {
    if (BLOCKS.includes(key) || !Array.isArray(value) || !value.length) continue
    if (!value.every((x) => x != null && typeof x === "object" && !Array.isArray(x))) continue
    if (value.some((x) => x instanceof Date)) continue
    const expected = BLOCKS.map((b) => `[[${b}]]`).join(", ")
    throw new PlanParseError(`unknown block [[${key}]] — expected one of ${expected}`, allOf(key))
  }
}

/** Validate the optional `macroplan_version` marker. Absent means the current
 *  version; a future version we don't understand is rejected rather than
 *  silently mis-rendered. */
function checkVersion(value: unknown): number | undefined {
  if (value == null) return undefined
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new PlanParseError(
      "`macroplan_version` must be a positive integer",
      top("macroplan_version"),
    )
  }
  if (value > FORMAT_VERSION) {
    throw new PlanParseError(
      `unsupported macroplan_version ${value} — this build understands up to ${FORMAT_VERSION}`,
      top("macroplan_version"),
    )
  }
  return value
}

/**
 * Enforce the positional rules of nested Features (F12, ADR-0004). A child
 * names its parent; siblings chain in file order. Every message names the key
 * to use instead, because a flat `parent` key trades structural safety for
 * references that can dangle — the messages are the price of that trade.
 */
function validateNesting(features: readonly RawFeature[], version: number | undefined): void {
  const v4 = (version ?? FORMAT_VERSION) >= 4
  const v5 = (version ?? FORMAT_VERSION) >= 5
  const byId = new Map(features.map((f) => [f.id, f]))
  const childCount = new Map<string, number>()
  const nested = features.some((f) => f.parent != null)

  if (nested && version === 1) {
    throw new PlanParseError(
      "`parent` needs macroplan_version = 2 — raise the version or remove the marker",
      [
        top("macroplan_version"),
        { block: "feature", which: (b) => b.parent != null, keys: ["parent"] },
      ],
    )
  }

  for (const f of features) {
    if (f.parent == null) continue
    const where = labelOf(f, version ?? FORMAT_VERSION)
    if (!v4) {
      if (f.parent === f.id) {
        throw new PlanParseError(
          `${where}: \`parent\` names the feature itself`,
          featureNamed(f.name, "parent"),
        )
      }
      if (!byId.has(f.parent)) {
        throw new PlanParseError(
          `${where}: \`parent\` "${f.parent}" names no feature`,
          featureNamed(f.name, "parent"),
        )
      }
    }
    childCount.set(f.parent, (childCount.get(f.parent) ?? 0) + 1)
  }

  // Walk each item up to its root; meeting an id twice is a cycle.
  const rootOf = new Map<string, RawFeature>()
  for (const f of features) {
    const seen = new Set<string>()
    let node = f
    while (node.parent != null) {
      if (seen.has(node.id)) {
        const path = [...seen, node.id].map((id) => byId.get(id)!.name).join(" → ")
        throw new PlanParseError(
          `${labelOf(f, version ?? FORMAT_VERSION)}: \`parent\` forms a cycle (${path})`,
          [...seen].map((id) => spotOf(byId.get(id)!, version ?? FORMAT_VERSION, "parent")),
        )
      }
      seen.add(node.id)
      node = byId.get(node.parent)!
    }
    rootOf.set(f.id, node)
  }

  // The anchor of each top-level parent's chain: its first leaf in reading order.
  const anchorOf = new Map<string, string>()
  const firstLeaf = (id: string): string => {
    const first = features.find((c) => c.parent === id)
    return first ? firstLeaf(first.id) : id
  }
  for (const f of features) {
    if (f.parent == null && childCount.has(f.id)) anchorOf.set(f.id, firstLeaf(f.id))
  }
  // Each leaf's place in its chain, walked as the chain is: depth-first, in file order.
  const leafIndex = new Map<string, number>()
  const index = (id: string): void => {
    const kids = features.filter((c) => c.parent === id)
    if (!kids.length) leafIndex.set(id, leafIndex.size)
    kids.forEach((k) => index(k.id))
  }
  anchorOf.forEach((_, root) => index(root))

  for (const f of features) {
    const fail = (msg: string, ...keys: string[]) => {
      const effective = version ?? FORMAT_VERSION
      throw new PlanParseError(`${labelOf(f, effective)}: ${msg}`, spotOf(f, effective, ...keys))
    }
    const isParent = childCount.has(f.id)
    const isChild = f.parent != null
    const kids = v4 ? "its Steps" : "its children"

    if (isParent) {
      // A Feature may keep its own Original Estimate: the promise its Steps
      // are the plan to meet (ADR-0008). Everything else is derived.
      // From v5 it also keeps its `start`, where its Steps start.
      const derived =
        f.kind === "step" ? DERIVED_ON_STEP : v5 ? DERIVED_ON_FEATURE : DERIVED_ON_FEATURE_V4
      for (const key of derived) {
        if (f[key] != null) fail(`\`${key}\` is derived from ${kids} — remove it`, key)
      }
      // A v4 file still anchored on its first Step: the Step's error says what to move.
      const anchoredOnStep = byId.get(anchorOf.get(f.id) ?? "")?.start != null
      if (v5 && f.kind === "feature" && f.start == null && !anchoredOnStep) {
        fail("missing `start` — its Steps start there")
      }
      if (f.with != null) {
        fail(
          `\`with\` goes on a Step without Steps — set it on the first Step inside "${f.name}"`,
          "with",
        )
      }
      if (f.reestimates.length) {
        fail(
          `\`reestimates\` is derived from ${kids} — re-estimate ${v4 ? "a Step" : "a child"} instead`,
          "reestimates",
        )
      }
      if (f.reestimateWeeks.length) {
        fail(
          `\`reestimate_weeks\` is derived from ${kids} — re-estimate ${v4 ? "a Step" : "a child"} instead`,
          "reestimate_weeks",
        )
      }
    }

    if (isChild) {
      if (!v4 && f.area != null) {
        fail("a child Feature sits in its parent's Area — remove `area`", "area")
      }
      if (!isParent) {
        if (!v4) {
          if (f.original != null)
            fail("a child Feature plans its Duration — use `weeks`, not `original`", "original")
          if (f.reestimates.length) {
            fail(
              "a child Feature re-estimates its Duration — use `reestimate_weeks`, not `reestimates`",
              "reestimates",
            )
          }
        }
        if (f.weeks == null) {
          fail(
            v4
              ? "missing `weeks` — a Step plans its Duration"
              : "missing `weeks` — a child Feature plans its Duration",
          )
        }
        const root = rootOf.get(f.id)!
        const isAnchor = anchorOf.get(root.id) === f.id
        if (f.with != null) {
          const withName = byId.get(f.with)!.name
          if (f.start != null) {
            fail("`with` and `start` both set where this Step starts — keep one", "with", "start")
          }
          if (isAnchor) {
            fail(
              v5
                ? `the first Step under "${root.name}" starts at the Feature's \`start\` — it has no earlier Step to start \`with\``
                : `the first Step under "${root.name}" anchors the chain with \`start\` — it has no earlier Step to start \`with\``,
              "with",
            )
          }
          if (leafIndex.get(firstLeaf(f.with))! >= leafIndex.get(f.id)!) {
            fail(`\`with\` "${withName}" must name a Step that starts before this one`, "with")
          }
        }
        if (v5 && isAnchor && f.start != null) {
          fail(
            `the first Step starts at its Feature's \`start\` — move \`start\` to feature "${root.name}", ` +
              `or declare macroplan_version = 4`,
            "start",
          )
        }
        if (
          v5 &&
          f.start != null &&
          root.start != null &&
          mondayOf(f.start) < mondayOf(root.start)
        ) {
          fail(`\`start\` is before its Feature's \`start\` (${root.start})`, "start")
        }
        if (!v5 && isAnchor && f.start == null) {
          fail(
            v4
              ? `missing \`start\` — the first Step under "${root.name}" anchors the chain`
              : `missing \`start\` — the first Feature of the chain under "${root.name}" anchors it`,
          )
        }
        let previous = f.weeks!
        for (const w of f.reestimateWeeks) {
          if (w <= previous) {
            fail(
              "each `reestimate_weeks` value must be longer than the one before — a Re-estimate is a slip",
              "reestimate_weeks",
            )
          }
          previous = w
        }
      }
    } else if (!isParent) {
      if (!v4 && f.weeks != null) {
        fail("`weeks` is for a child Feature — a top-level Feature uses `original`", "weeks")
      }
      if (!v4 && f.reestimateWeeks.length) {
        fail(
          "`reestimate_weeks` is for a child Feature — a top-level Feature uses `reestimates`",
          "reestimate_weeks",
        )
      }
      if (f.start == null) fail("missing `start`")
      if (f.original == null) fail("missing `original`")
    }
  }
}

/** Before v5 a chain was anchored on its first leaf Step's `start`: move it to
 *  the Feature, where v5 writes it, so the plan reads one shape. */
function liftAnchorStarts(features: RawFeature[]): void {
  const firstChild = new Map<string, RawFeature>()
  for (const f of features) {
    if (f.parent != null && !firstChild.has(f.parent)) firstChild.set(f.parent, f)
  }
  for (const root of features) {
    if (root.parent != null || !firstChild.has(root.id)) continue
    let leaf = firstChild.get(root.id)!
    while (firstChild.has(leaf.id)) leaf = firstChild.get(leaf.id)!
    root.start = leaf.start
    delete leaf.start
  }
}

/** Feature names are the join key for a Milestone's `requires`, so they must be
 *  unique — otherwise a requirement resolves ambiguously to the first match. */
function requireUniqueFeatureNames(features: readonly { name: string }[]): void {
  const seen = new Set<string>()
  for (const f of features) {
    if (seen.has(f.name)) {
      throw new PlanParseError(
        `duplicate feature name "${f.name}" — feature names must be unique`,
        featureNamed(f.name, "name"),
      )
    }
    seen.add(f.name)
  }
}

function asBlocks(value: unknown, key: string): unknown[] {
  if (value == null) return []
  if (!Array.isArray(value)) {
    throw new PlanParseError(`\`${key}\` must be written as [[${key}]] blocks`, top(key))
  }
  return value
}

/** "feature \"Payments\"" when the block carries a name, else "feature #2". */
function blockWhere(kind: string, block: unknown, i: number): string {
  const name =
    block != null && typeof block === "object" && "name" in block
      ? (block as { name: unknown }).name
      : undefined
  return name != null && name !== "" ? `${kind} "${String(name)}"` : `${kind} #${i + 1}`
}

/** Validate `value` against `schema`, raising a contextual PlanParseError
 *  pointed at `at` — narrowed to the offending key when the block has it. */
function check<S extends v.GenericSchema>(
  schema: S,
  value: unknown,
  where: string,
  at: Spot,
  field?: string,
): v.InferOutput<S> {
  const result = v.safeParse(schema, value)
  if (!result.success) {
    const issue = result.issues[0]
    const key = issue.path?.[0]?.key
    const spot = "which" in at && typeof key === "string" ? { ...at, keys: [key] } : at
    throw new PlanParseError(`${where}: ${friendly(issue, field)}`, spot)
  }
  return result.output
}

type Issue = {
  readonly message: string
  readonly received: string
  readonly path?: ReadonlyArray<{ readonly key: unknown }>
}

/** Render an issue against the offending field, e.g. "`start` must be a date"
 *  — or "missing `original`" when the key is absent (valibot reports its own
 *  "Invalid key" wording for that, which isn't fit to show the author). */
function friendly(issue: Issue, fallbackField?: string): string {
  const key = issue.path?.[0]?.key
  const field = typeof key === "string" ? key : fallbackField
  if (issue.received === "undefined") return field ? `missing \`${field}\`` : "missing value"
  return field ? `\`${field}\` ${issue.message}` : issue.message
}
