// Schema-aware completion for the Macroplan TOML editor.
//
// The key / value lists below mirror the schema in `src/model/parse.ts`.
// Keep them in sync when fields are added, removed, or renamed.

import type { Widen } from "../i18n/widen"
import enEditor from "../i18n/en/editor"

export interface Completion {
  /** Text shown in the popup. */
  label: string
  /** Text inserted in place of source[from..to]. */
  insert: string
  /** Greyed hint shown after the label. */
  detail?: string
  /** Used for prefix matching when it differs from `label` (e.g. headers). */
  filter?: string
}

export interface CompletionContext {
  /** Replace source[from..to] with the chosen completion's `insert`. */
  from: number
  to: number
  items: Completion[]
}

export type Block = "plan" | "feature" | "step" | "milestone" | "break"

/** The popup's greyed hints, in the reader's language. English by default, so
 *  this module stays free of Vue and of the current-language state. */
export type CompletionDetails = Widen<typeof enEditor.completion>

/** The keys each block takes, with their hints: the popup offers them, the
 *  Format reference lists them. */
export function blockKeys(d: CompletionDetails = enEditor.completion): Record<Block, Completion[]> {
  return {
    plan: [
      { label: "title", insert: "title = ", detail: d.planTitle },
      { label: "start", insert: "start = ", detail: d.leftEdge },
      { label: "end", insert: "end = ", detail: d.rightEdge },
    ],
    feature: [
      { label: "name", insert: "name = ", detail: d.required },
      { label: "start", insert: "start = ", detail: d.featureStart },
      { label: "original", insert: "original = ", detail: d.original },
      { label: "reestimates", insert: "reestimates = ", detail: d.dates },
      { label: "delivered", insert: "delivered = ", detail: d.date },
      { label: "status", insert: "status = ", detail: d.statuses },
      { label: "learning", insert: "learning = ", detail: d.string },
      { label: "problem", insert: "problem = ", detail: d.problem },
      { label: "countermeasure", insert: "countermeasure = ", detail: d.countermeasure },
      { label: "area", insert: "area = ", detail: d.area },
    ],
    step: [
      { label: "feature", insert: "feature = ", detail: d.stepFeature },
      { label: "parent", insert: "parent = ", detail: d.stepParent },
      { label: "name", insert: "name = ", detail: d.required },
      { label: "start", insert: "start = ", detail: d.stepStart },
      { label: "with", insert: "with = ", detail: d.stepWith },
      { label: "weeks", insert: "weeks = ", detail: d.weeks },
      { label: "reestimate_weeks", insert: "reestimate_weeks = ", detail: d.reestimateWeeks },
      { label: "delivered", insert: "delivered = ", detail: d.date },
      { label: "status", insert: "status = ", detail: d.statuses },
      { label: "problem", insert: "problem = ", detail: d.problem },
      { label: "countermeasure", insert: "countermeasure = ", detail: d.countermeasure },
      { label: "learning", insert: "learning = ", detail: d.string },
    ],
    milestone: [
      { label: "name", insert: "name = ", detail: d.required },
      { label: "week", insert: "week = ", detail: d.milestoneWeek },
      { label: "requires", insert: "requires = ", detail: d.requires },
    ],
    break: [
      { label: "name", insert: "name = ", detail: d.breakName },
      { label: "from", insert: "from = ", detail: d.breakFrom },
      { label: "to", insert: "to = ", detail: d.breakTo },
    ],
  }
}

function headersOf(d: CompletionDetails): Completion[] {
  return [
    { label: "[[feature]]", insert: "[[feature]]", detail: d.newFeature, filter: "feature" },
    { label: "[[step]]", insert: "[[step]]", detail: d.newStep, filter: "step" },
    {
      label: "[[milestone]]",
      insert: "[[milestone]]",
      detail: d.newMilestone,
      filter: "milestone",
    },
    { label: "[[break]]", insert: "[[break]]", detail: d.newBreak, filter: "break" },
  ]
}

const STATUSES = ["on-track", "at-risk", "off-track"] // keep in sync with parse.ts

/** What to suggest at `caret` in `source`, or null when nothing applies.
 *  `today` (yyyy-mm-dd) seeds the date suggestions; injectable for tests.
 *  `details` words the greyed hints; English unless the caller passes another.
 *  `invoked` is true when the author asked for suggestions (Ctrl+Space or ⌥+Space): only
 *  then does a bare line offer its keys, so Enter on a fresh line stays a newline. */
export function getCompletions(
  source: string,
  caret: number,
  today: string = todayYmd(),
  details: CompletionDetails = enEditor.completion,
  invoked = false,
): CompletionContext | null {
  const lineStart = source.lastIndexOf("\n", caret - 1) + 1
  const linePrefix = source.slice(lineStart, caret)

  // ── value: status = "<here>" — while typing, not once the quote is closed ──
  const status = /^(\s*status\s*=\s*)"?([A-Za-z-]*)$/.exec(linePrefix)
  if (status) {
    const items = filter(
      STATUSES.map((s) => ({ label: s, insert: `"${s}"` })),
      status[2],
    )
    return result(lineStart + status[1].length, closeAt(source, caret, status[0]), items)
  }

  // ── value: a date field — start = <here>, week = <here>, … ────────────────
  // Only on an empty value, so it never fights a date already being typed
  // (the chained refresh after picking the key surfaces these immediately).
  if (/^\s*(?:start|end|original|delivered|week|from|to)\s*=\s*$/.test(linePrefix)) {
    return result(caret, caret, dateItems(today, details))
  }

  // ── value: reestimates = [ … <here> ] — a date for a fresh array element ──
  const inReestimates = /reestimates\s*=\s*\[[^\]]*$/.test(linePrefix)
  if (inReestimates && /[[,]\s*$/.test(linePrefix)) {
    return result(caret, caret, dateItems(today, details))
  }

  const block = currentBlock(source, lineStart)

  // ── value: requires = [ "<here>" … ]  (milestones only) ───────────────────
  if (block === "milestone" && /requires\s*=\s*\[[^\]]*$/.test(linePrefix)) {
    const token = /("?)([^",[\]]*)$/.exec(linePrefix)!
    const items = filter(
      featureNames(source).map((n) => ({ label: n, insert: `"${n}"` })),
      token[2],
    )
    const to = closeAt(source, caret, token[1], /^[^",[\]\n]*"/)
    return result(caret - token[1].length - token[2].length, to, items)
  }

  // ── value: area = "<here>" — Areas are implicit, so the only guard against
  //    spelling drift is offering the ones already in the plan ─────────────────
  if (block === "feature") {
    const area = /^(\s*area\s*=\s*)"?([^"]*)$/.exec(linePrefix)
    if (area) {
      const items = filter(
        areaNames(source).map((a) => ({ label: a, insert: `"${a}"` })),
        area[2],
      )
      return result(lineStart + area[1].length, closeAt(source, caret, area[0]), items)
    }
  }

  // ── value: feature = "<here>" — the Feature a Step belongs to ─────────────
  if (block === "step") {
    const feature = /^(\s*feature\s*=\s*)"?([^"]*)$/.exec(linePrefix)
    if (feature) {
      const items = filter(
        featureNames(source).map((n) => ({ label: n, insert: `"${n}"` })),
        feature[2],
      )
      return result(lineStart + feature[1].length, closeAt(source, caret, feature[0]), items)
    }

    // ── value: parent = "<here>" or with = "<here>" — a Step of the same
    //    Feature, not itself. With no feature yet, any Feature's Step, and
    //    picking one writes the feature line too: both name a Step only within
    //    its Feature ───────────────────────────────────────────────────────────
    const ref = /^(\s*(parent|with)\s*=\s*)"?([^"]*)$/.exec(linePrefix)
    if (ref) {
      const [line, head, key, typed] = ref
      const region = blockRegion(source, lineStart, block)
      const own = /^[ \t]*name\s*=\s*"([^"]*)"/m.exec(region)?.[1]
      const feat = /^[ \t]*feature\s*=\s*"([^"]*)"/m.exec(region)?.[1]
      const to = closeAt(source, caret, line)
      if (feat === undefined) {
        const indent = /^\s*/.exec(head)![0]
        const items = filter(
          stepsOf(source).map((s) => ({
            label: s.name,
            insert: `${indent}feature = "${s.feature}"\n${indent}${key} = "${s.name}"`,
            detail: details.stepParentOf(s.feature),
          })),
          typed,
        )
        return result(lineStart, to, items)
      }
      const items = filter(
        stepsOf(source)
          .filter((s) => s.feature === feat && s.name !== own)
          .map((s) => ({ label: s.name, insert: `"${s.name}"` })),
        typed,
      )
      return result(lineStart + head.length, to, items)
    }
  }

  // ── key / header position: only indentation then an optional word ─────────
  const key = /^(\s*)(\[*)([A-Za-z_]*)$/.exec(linePrefix)
  if (key) {
    const [, indent, brackets, word] = key
    if (brackets) {
      return result(
        lineStart + indent.length,
        caret,
        filter(headerItems(source, lineStart, details), word),
      )
    }
    if (!word && !invoked) return null
    const keys = blockKeys(details)[block]
    const taken = presentKeys(source, lineStart, block)
    const remaining = keys.filter((k) => !taken.has(k.label))
    // Volunteer a new block header only once there's a blank line above: a new
    // [[…]] wants a gap before it, so offering one right under the last property
    // (or straight after the header line) pops the menu up too eagerly. Typing a
    // bare `[` still summons headers anywhere (handled above). With all keys set
    // and no gap, `remaining` is empty ⇒ result() returns null ⇒ no popup.
    const items = filter(
      blankLineAbove(source, lineStart) ? [...remaining, ...headersOf(details)] : remaining,
      word,
    )
    return result(caret - word.length, caret, items)
  }

  return null
}

/** Where a quoted value's replacement ends: past the closing quote when the
 *  author has opened the string and its closing quote already follows the caret
 *  (auto-closed, or an existing value being retyped), so picking an item never
 *  leaves a doubled `""`. Otherwise at the caret. `typed` is the matched text
 *  before the caret; `rest` matches the value's remaining characters. */
function closeAt(source: string, caret: number, typed: string, rest = /^[^"\n]*"/): number {
  if (!typed.includes('"')) return caret
  const m = rest.exec(source.slice(caret))
  return m ? caret + m[0].length : caret
}

function result(from: number, to: number, items: Completion[]): CompletionContext | null {
  return items.length ? { from, to, items } : null
}

/** Header completions for a bare `[`. When the block above isn't already set off
 *  by a blank line, the insert carries a leading newline so accepting `[[…]]`
 *  never glues the new block onto the previous one. (At the top of the document
 *  there's nothing to separate, so no gap is added.) */
function headerItems(source: string, lineStart: number, d: CompletionDetails): Completion[] {
  const headers = headersOf(d)
  if (lineStart === 0 || blankLineAbove(source, lineStart)) return headers
  return headers.map((h) => ({ ...h, insert: "\n" + h.insert }))
}

/** Is the line directly above the caret's line blank (empty or whitespace only)?
 *  Gates header suggestions to the "two new lines" rule — see the key branch. */
function blankLineAbove(source: string, lineStart: number): boolean {
  if (lineStart === 0) return false // top of the document — nothing above
  const prevStart = source.lastIndexOf("\n", lineStart - 2) + 1
  return /^[ \t]*$/.test(source.slice(prevStart, lineStart - 1))
}

/** Today as yyyy-mm-dd in the author's local zone — the calendar day they see,
 *  not UTC's (which slips a day near midnight). Injectable keeps tests stable. */
function todayYmd(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Date suggestions: the full date (easy to tweak the day/month in place) and
 *  the current-year prefix (accept it, then type the month-day). */
function dateItems(today: string, d: CompletionDetails): Completion[] {
  return [
    { label: today, insert: today, detail: d.today },
    { label: today.slice(0, 5), insert: today.slice(0, 5), detail: d.thisYear },
  ]
}

function filter(items: Completion[], word: string): Completion[] {
  if (!word) return items
  const w = word.toLowerCase()
  return items.filter((i) => (i.filter ?? i.label).toLowerCase().startsWith(w))
}

const HEADER_RE = /^[ \t]*\[\[(feature|step|milestone|break)\]\]/gm

/** The block owning the line at `lineStart` — 'plan' before the first header. */
function currentBlock(source: string, lineStart: number): Block {
  let block: Block = "plan"
  HEADER_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = HEADER_RE.exec(source)) !== null && m.index < lineStart) {
    block = m[1] as Block
  }
  return block
}

/** Keys already written in the current block, so we don't offer duplicates. */
function presentKeys(source: string, lineStart: number, block: Block): Set<string> {
  const taken = new Set<string>()
  const region = blockRegion(source, lineStart, block)
  const keyLine = /^[ \t]*([A-Za-z][\w-]*)\s*=/gm
  let m: RegExpExecArray | null
  while ((m = keyLine.exec(region)) !== null) taken.add(m[1])
  return taken
}

/** The source text of the block owning the line at `lineStart`. */
function blockRegion(source: string, lineStart: number, block: Block): string {
  const headers: number[] = []
  HEADER_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = HEADER_RE.exec(source)) !== null) headers.push(m.index)

  let start = 0
  let end = source.length
  if (block === "plan") {
    end = headers[0] ?? source.length
  } else {
    for (let i = 0; i < headers.length; i++) {
      if (headers[i] < lineStart) {
        start = headers[i]
        end = headers[i + 1] ?? source.length
      } else break
    }
  }

  return source.slice(start, end)
}

/** Areas already used in the plan. Case-insensitively deduplicated, keeping the
 *  first spelling — the same rule the renderer labels a band by. */
function areaNames(source: string): string[] {
  const re = /^[ \t]*area\s*=\s*"([^"]*)"/gm
  const seen = new Map<string, string>()
  let m: RegExpExecArray | null
  while ((m = re.exec(source)) !== null) {
    const area = m[1].trim()
    if (area && !seen.has(area.toLowerCase())) seen.set(area.toLowerCase(), area)
  }
  return [...seen.values()]
}

/** Every `[[step]]` block that names both its feature and itself. */
function stepsOf(source: string): { feature: string; name: string }[] {
  const steps: { feature: string; name: string }[] = []
  const blocks = source.split(/^[ \t]*(?=\[\[(?:feature|step|milestone|break)\]\])/m)
  for (const b of blocks) {
    if (!/^\[\[step\]\]/.test(b)) continue
    const feature = /^[ \t]*feature\s*=\s*"([^"]*)"/m.exec(b)?.[1]
    const name = /^[ \t]*name\s*=\s*"([^"]*)"/m.exec(b)?.[1]
    if (feature !== undefined && name) steps.push({ feature, name })
  }
  return steps
}

/** Names declared in `[[feature]]` blocks — the valid targets for `requires`. */
function featureNames(source: string): string[] {
  const re = /^[ \t]*\[\[(feature|step|milestone|break)\]\]|^[ \t]*name\s*=\s*"([^"]*)"/gm
  const names = new Set<string>()
  let block: Block = "plan"
  let m: RegExpExecArray | null
  while ((m = re.exec(source)) !== null) {
    if (m[1]) block = m[1] as Block
    else if (m[2] && block === "feature") names.add(m[2])
  }
  return [...names]
}
