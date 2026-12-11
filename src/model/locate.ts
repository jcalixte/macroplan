/**
 * Where a parse error points in the source. The parser knows *what* is wrong
 * (a block, a key); this module finds *where* that is, by scanning the source
 * text the TOML parser already accepted.
 */
export type Spot =
  /** A 1-based line, as the TOML parser reports a syntax error. */
  | { readonly line: number }
  /** Keys at the top of the file, before any block. */
  | { readonly top: readonly string[] }
  /** Blocks of one kind — by position among that kind, or by content — and,
   *  when the error is about some of their keys, those keys' lines. */
  | {
      readonly block: string
      readonly which: number | ((block: Record<string, unknown>) => boolean)
      readonly keys?: readonly string[]
    }

export interface Section {
  /** The header's name, or null for the keys before the first header. */
  readonly kind: string | null
  /** `[[kind]]` rather than `[kind]`. */
  readonly array: boolean
  /** 1-based line of the header (0 for the top section). */
  readonly header: number
  /** 1-based lines of the section's body, inclusive. */
  readonly first: number
  readonly last: number
}

const HEADER = /^\s*\[(\[)?\s*([A-Za-z0-9_-]+|"[^"\n]*"|'[^'\n]*')\s*\](\])?\s*(#.*)?$/

/** The 1-based source lines `spots` point at, ascending and without repeats. */
export function locate(
  source: string,
  data: Record<string, unknown>,
  spots: Spot | readonly Spot[],
): number[] {
  const lines = source.split(/\r\n|\n|\r/)
  const inString = multilineStringLines(lines)
  const sections = scan(lines, inString)

  const keyLine = (s: Section, key: string): number | undefined => {
    const pattern = new RegExp(`^\\s*(${escape(key)}|"${escape(key)}"|'${escape(key)}')\\s*=`)
    for (let n = s.first; n <= s.last; n++) {
      if (!inString[n - 1] && pattern.test(lines[n - 1])) return n
    }
    return undefined
  }

  const found: number[] = []
  for (const spot of ([] as Spot[]).concat(spots)) {
    if ("line" in spot) {
      if (spot.line >= 1 && spot.line <= lines.length) found.push(spot.line)
    } else if ("top" in spot) {
      for (const key of spot.top) {
        const line =
          keyLine(sections[0], key) ?? sections.find((s) => s.kind === key && s.header)?.header
        if (line != null) found.push(line)
      }
    } else {
      const blocks = Array.isArray(data[spot.block]) ? (data[spot.block] as unknown[]) : []
      const ofKind = sections.filter((s) => s.kind === spot.block && s.array)
      const indexes =
        typeof spot.which === "number"
          ? [spot.which]
          : blocks.flatMap((b, i) => (isTable(b) && (spot.which as Matcher)(b) ? [i] : []))
      for (const i of indexes) {
        const s = ofKind[i]
        if (!s) continue
        const keyed = (spot.keys ?? []).flatMap((k) => keyLine(s, k) ?? [])
        found.push(...(keyed.length ? keyed : [s.header]))
      }
    }
  }
  return [...new Set(found)].sort((a, b) => a - b)
}

type Matcher = (block: Record<string, unknown>) => boolean

function isTable(b: unknown): b is Record<string, unknown> {
  return b != null && typeof b === "object" && !Array.isArray(b)
}

/** Split the source at its table headers. Section 0 is the top of the file. */
export function scan(lines: readonly string[], inString: readonly boolean[]): Section[] {
  const sections: Section[] = []
  let open = { kind: null as string | null, array: false, header: 0, first: 1 }
  lines.forEach((text, i) => {
    if (inString[i]) return
    const m = HEADER.exec(text)
    if (!m || Boolean(m[1]) !== Boolean(m[3])) return
    sections.push({ ...open, last: i })
    const name = m[2].replace(/^["']|["']$/g, "")
    open = { kind: name, array: Boolean(m[1]), header: i + 1, first: i + 2 }
  })
  sections.push({ ...open, last: lines.length })
  return sections
}

/** For each line, whether it starts inside a `"""` or `'''` string — such a
 *  line is text, never a header or a key. */
export function multilineStringLines(lines: readonly string[]): boolean[] {
  let open: string | null = null
  return lines.map((text) => {
    const starts = open != null
    for (const m of text.matchAll(/"""|'''/g)) {
      if (open == null) open = m[0]
      else if (open === m[0]) open = null
    }
    return starts
  })
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
