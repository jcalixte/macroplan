/**
 * Renaming a name in the source, along with every place that refers to it:
 * - a Feature: its `name`, its Steps' `feature`, Milestones' `requires`, and a
 *   v1–v3 Feature's `parent`;
 * - a Step: its `name`, and the `parent` and `with` of its Feature's Steps;
 * - an Area: every Feature's `area` that spells it, whatever the case;
 * - a Milestone or a Break: its `name` alone, since nothing refers to it.
 * Works on the text, so comments, layout and quoting survive.
 */
import { parse as parseToml } from "smol-toml"
import { multilineStringLines, scan, type Section } from "./locate"

/** A name that F2 can rename. Milestones and Breaks need not be uniquely
 *  named, so they are found by their place among their kind. */
export type Target =
  | { readonly kind: "feature"; readonly name: string }
  | { readonly kind: "step"; readonly feature: string; readonly name: string }
  | { readonly kind: "area"; readonly name: string }
  | { readonly kind: "milestone" | "break"; readonly name: string; readonly index: number }

/** Replace source[from..to] with `insert`. */
export interface Replacement {
  readonly from: number
  readonly to: number
  readonly insert: string
}

/** A string value in the source: its span, quotes included, and what it reads as. */
interface Token {
  readonly from: number
  readonly to: number
  readonly value: string
  readonly literal: boolean
}

/** Which keys of which blocks name a Feature. */
const FEATURE_REFERENCES: Record<string, readonly string[]> = {
  feature: ["name", "parent"],
  step: ["feature"],
  milestone: ["requires"],
}

/** Which keys of a Step name a Step of its Feature. */
const STEP_REFERENCES = ["name", "parent", "with"] as const

/** Two spellings that differ only in case or surrounding space are one Area. */
const areaKey = (area: string) => area.trim().toLowerCase()

/** What the caret at `offset` names: the name on its line when that line names
 *  something else (a Step's `feature`, `parent` or `with`, a Feature's `area`
 *  or `parent`, a string in `requires`), else its block's own. */
export function targetAt(source: string, offset: number): Target | null {
  const doc = read(source)
  const line = doc.lineAt(offset)
  const s = doc.sections.find((s) => s.array && s.header && s.header <= line && line <= s.last)
  if (!s) return null
  const key = line === s.header ? null : doc.keyAt(s, line)
  const one = (k: string) => doc.values(s, k)[0]?.value
  const own = one("name")
  switch (s.kind) {
    case "feature": {
      const area = one("area")
      if (key === "area" && area?.trim()) return { kind: "area", name: area }
      const parent = one("parent")
      if (key === "parent" && parent) return { kind: "feature", name: parent }
      return own == null ? null : { kind: "feature", name: own }
    }
    case "step": {
      const feature = one("feature")
      if (feature == null) return null
      if (key === "feature") return { kind: "feature", name: feature }
      const named = key === "parent" || key === "with" ? one(key) : undefined
      if (named) return { kind: "step", feature, name: named }
      return own == null ? null : { kind: "step", feature, name: own }
    }
    case "milestone":
    case "break": {
      if (s.kind === "milestone" && key === "requires") {
        const hit = doc.values(s, "requires").find((t) => t.from <= offset && offset <= t.to)
        if (hit) return { kind: "feature", name: hit.value }
      }
      const index = doc.blocks(s.kind).indexOf(s)
      return own == null ? null : { kind: s.kind, name: own, index }
    }
  }
  return null
}

/** The edits that rename `target` to `to`, in source order. */
export function renameEdits(source: string, target: Target, to: string): Replacement[] {
  const doc = read(source)
  const out: Replacement[] = []
  const rewrite = (tokens: Token[], match: (value: string) => boolean) => {
    for (const t of tokens) {
      if (match(t.value)) out.push({ from: t.from, to: t.to, insert: quote(to, t.literal) })
    }
  }
  switch (target.kind) {
    case "feature":
      for (const s of doc.sections) {
        const keys = s.array && s.kind ? FEATURE_REFERENCES[s.kind] : undefined
        for (const key of keys ?? []) rewrite(doc.values(s, key), (v) => v === target.name)
      }
      break
    case "step":
      for (const s of doc.stepsOf(target.feature)) {
        for (const key of STEP_REFERENCES) rewrite(doc.values(s, key), (v) => v === target.name)
      }
      break
    case "area":
      for (const s of doc.blocks("feature")) {
        rewrite(doc.values(s, "area"), (v) => areaKey(v) === areaKey(target.name))
      }
      break
    case "milestone":
    case "break": {
      const s = doc.blocks(target.kind)[target.index]
      if (s) rewrite(doc.values(s, "name"), (v) => v === target.name)
    }
  }
  return out.sort((a, b) => a.from - b.from)
}

/** Whether `to` already names another thing of `target`'s kind, in its scope:
 *  the plan for a Feature or an Area, its Feature for a Step. */
export function isTaken(source: string, target: Target, to: string): boolean {
  const doc = read(source)
  const names = (blocks: Section[]) => blocks.flatMap((s) => doc.values(s, "name"))
  switch (target.kind) {
    case "feature":
      return to !== target.name && names(doc.blocks("feature")).some((t) => t.value === to)
    case "step":
      return to !== target.name && names(doc.stepsOf(target.feature)).some((t) => t.value === to)
    case "area":
      return (
        areaKey(to) !== areaKey(target.name) &&
        doc
          .blocks("feature")
          .some((s) => doc.values(s, "area").some((t) => areaKey(t.value) === areaKey(to)))
      )
    default:
      return false
  }
}

export function applyReplacements(source: string, edits: readonly Replacement[]): string {
  let out = ""
  let at = 0
  for (const e of edits) {
    out += source.slice(at, e.from) + e.insert
    at = e.to
  }
  return out + source.slice(at)
}

/** Where `offset` lands once `edits` are applied. Inside a replaced value it
 *  moves to the end of the new text, before its closing quote. */
export function mapOffset(edits: readonly Replacement[], offset: number): number {
  let shift = 0
  for (const e of edits) {
    if (offset <= e.from) break
    if (offset < e.to) return e.from + shift + Math.max(0, e.insert.length - 1)
    shift += e.insert.length - (e.to - e.from)
  }
  return offset + shift
}

/** `name` as a TOML string, a literal one when it was and still can be. */
function quote(name: string, literal: boolean): string {
  // eslint-disable-next-line no-control-regex
  if (literal && !/['\x00-\x08\x0a-\x1f\x7f]/.test(name)) return `'${name}'`
  // JSON's escapes are TOML's, bar DEL, which TOML wants escaped too.
  return JSON.stringify(name).replace(/\x7f/g, "\\u007F")
}

function read(source: string) {
  const starts = [0]
  for (const m of source.matchAll(/\r\n|\n|\r/g)) starts.push(m.index + m[0].length)
  const lines = source.split(/\r\n|\n|\r/)
  const inString = multilineStringLines(lines)
  const sections = scan(lines, inString)

  /** The 1-based line holding `offset`. */
  const lineAt = (offset: number) => {
    let n = 0
    while (n + 1 < starts.length && starts[n + 1] <= offset) n++
    return n + 1
  }

  /** The string values of `key` in section `s`: one, or each of an array's. */
  const values = (s: Section, key: string): Token[] => {
    const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const pattern = new RegExp(`^\\s*(?:${k}|"${k}"|'${k}')\\s*=\\s*`)
    for (let n = s.first; n <= s.last; n++) {
      if (inString[n - 1]) continue
      const m = pattern.exec(lines[n - 1])
      if (!m) continue
      const at = starts[n - 1] + m[0].length
      if (source[at] === "[") return readArray(source, at)
      const token = readString(source, at)
      return token ? [token] : []
    }
    return []
  }

  /** The key whose value the 1-based `line` holds: the last `key =` at or above
   *  it in section `s`, so a line inside a multi-line array counts as its key's. */
  const keyAt = (s: Section, line: number): string | null => {
    for (let n = Math.min(line, s.last); n >= s.first; n--) {
      if (inString[n - 1]) continue
      const m = KEY.exec(lines[n - 1])
      if (m) return m[1].replace(/^["']|["']$/g, "")
    }
    return null
  }

  const blocks = (kind: string) => sections.filter((s) => s.array && s.kind === kind)

  /** The `[[step]]` blocks of Feature `feature`. */
  const stepsOf = (feature: string) =>
    blocks("step").filter((s) => values(s, "feature")[0]?.value === feature)

  return { sections, lineAt, values, keyAt, blocks, stepsOf }
}

const KEY = /^\s*([A-Za-z0-9_-]+|"[^"\n]*"|'[^'\n]*')\s*=/

/** The single-line string starting at `at`, if one does. */
function readString(source: string, at: number): Token | null {
  const q = source[at]
  if ((q !== '"' && q !== "'") || source.startsWith(q.repeat(3), at)) return null
  let i = at + 1
  while (i < source.length && source[i] !== q && source[i] !== "\n" && source[i] !== "\r") {
    i += q === '"' && source[i] === "\\" ? 2 : 1
  }
  if (source[i] !== q) return null
  const raw = source.slice(at, i + 1)
  if (q === "'") return { from: at, to: i + 1, value: raw.slice(1, -1), literal: true }
  try {
    const value = (parseToml(`v = ${raw}`) as { v: unknown }).v
    return typeof value === "string" ? { from: at, to: i + 1, value, literal: false } : null
  } catch {
    return null
  }
}

/** The strings of the array opening at `at`, which may span lines and hold comments. */
function readArray(source: string, at: number): Token[] {
  const out: Token[] = []
  let depth = 0
  let i = at
  while (i < source.length) {
    const ch = source[i]
    if (ch === "[") depth++
    else if (ch === "]") {
      if (--depth === 0) break
    } else if (ch === "#") {
      while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i++
      continue
    } else if (ch === '"' || ch === "'") {
      const token = readString(source, i)
      if (!token) break
      if (depth === 1) out.push(token)
      i = token.to
      continue
    }
    i++
  }
  return out
}
