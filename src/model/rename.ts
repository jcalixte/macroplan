/**
 * Renaming a Feature in the source: its own `name`, and every place that names
 * it — a Step's `feature`, a Milestone's `requires`, a v1–v3 Feature's
 * `parent`. Works on the text, so comments, layout and quoting survive.
 */
import { parse as parseToml } from "smol-toml"
import { multilineStringLines, scan, type Section } from "./locate"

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
const REFERENCES: Record<string, readonly string[]> = {
  feature: ["name", "parent"],
  step: ["feature"],
  milestone: ["requires"],
}

/** The Feature the caret at `offset` is in: its own block, one of its Steps, or
 *  its name in a Milestone's `requires`. */
export function featureAt(source: string, offset: number): string | null {
  const doc = read(source)
  const line = doc.lineAt(offset)
  const section = doc.sections.find(
    (s) => s.array && s.header && s.header <= line && line <= s.last,
  )
  if (!section) return null
  if (section.kind === "feature") return doc.values(section, "name")[0]?.value ?? null
  if (section.kind === "step") return doc.values(section, "feature")[0]?.value ?? null
  if (section.kind === "milestone") {
    const hit = doc.values(section, "requires").find((t) => t.from <= offset && offset <= t.to)
    return hit?.value ?? null
  }
  return null
}

/** Every Feature's name, in source order. */
export function featureNames(source: string): string[] {
  const doc = read(source)
  return doc.sections
    .filter((s) => s.array && s.kind === "feature")
    .flatMap((s) => doc.values(s, "name").map((t) => t.value))
}

/** The edits that rename Feature `from` to `to`, in source order. */
export function renameFeature(source: string, from: string, to: string): Replacement[] {
  const doc = read(source)
  const out: Replacement[] = []
  for (const s of doc.sections) {
    const keys = s.array && s.kind ? REFERENCES[s.kind] : undefined
    for (const key of keys ?? []) {
      for (const t of doc.values(s, key)) {
        if (t.value === from) out.push({ from: t.from, to: t.to, insert: quote(to, t.literal) })
      }
    }
  }
  return out.sort((a, b) => a.from - b.from)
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

  return { sections, lineAt, values }
}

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
