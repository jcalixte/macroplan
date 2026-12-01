// Double-quote pairing for the Macroplan TOML editor: typing `"` opens a pair,
// types over the closing one, and Backspace inside an empty pair removes both.

/** Replace source[from..to] with `insert`, then put the caret at `caret`. */
export interface Edit {
  from: number
  to: number
  insert: string
  caret: number
}

/** Is `caret` inside a basic string on its line, or right after a backslash in one? Escaped
 *  quotes don't count and a `#` outside a string starts a comment. */
function lineState(source: string, caret: number): "code" | "string" | "escape" | "comment" {
  const lineStart = source.lastIndexOf("\n", caret - 1) + 1
  let inString = false
  for (let i = lineStart; i < caret; i++) {
    const ch = source[i]
    if (inString) {
      if (ch === "\\") {
        if (i + 1 === caret) return "escape"
        i++
      } else if (ch === '"') inString = false
    } else if (ch === '"') inString = true
    else if (ch === "#") return "comment"
  }
  return inString ? "string" : "code"
}

/** The edit for typing `"` over source[start..end], or null to let the browser
 *  insert it as usual. Inside a string the quote closes it — over the closing
 *  quote already there, or as a lone `"` when the string is still open (the
 *  author retyping its last word). Outside one it opens a pair, unless it would
 *  glue onto a word or another quote. */
export function typeQuote(source: string, start: number, end: number): Edit | null {
  if (start !== end) return null
  const caret = start
  const before = source[caret - 1] ?? ""
  const after = source[caret] ?? ""
  const state = lineState(source, caret)
  if (state === "comment" || state === "escape") return null
  if (state === "string") {
    return after === '"' ? { from: caret, to: caret, insert: "", caret: caret + 1 } : null
  }
  if (/[\w"]/.test(before)) return null
  if (after && !/[\s\],}]/.test(after)) return null
  return { from: caret, to: caret, insert: '""', caret: caret + 1 }
}

/** The edit for Backspace at `caret` between an empty pair `"|"`, or null. */
export function deleteQuotePair(source: string, start: number, end: number): Edit | null {
  if (start !== end) return null
  const caret = start
  if (source[caret - 1] !== '"' || source[caret] !== '"') return null
  if (lineState(source, caret - 1) !== "code") return null
  return { from: caret - 1, to: caret + 1, insert: "", caret: caret - 1 }
}

/** Is `caret` inside a string with text before it on its line — editing a
 *  value, as opposed to having just opened an empty `"|"`? */
export function midString(source: string, caret: number): boolean {
  const state = lineState(source, caret)
  if (state !== "string" && state !== "escape") return false
  return !(source[caret - 1] === '"' && lineState(source, caret - 1) === "code")
}
