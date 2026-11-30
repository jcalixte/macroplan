/** Pixel metrics of the monospace, non-wrapping source textarea. */
export interface EditorMetrics {
  charWidth: number
  lineHeight: number
  padLeft: number
  padTop: number
}

export interface Rect {
  x: number
  y: number
  w: number
}

export interface CaretBox {
  /** Top-left of the caret, in the textarea's content coordinates (before scroll). */
  x: number
  y: number
  /** One rect per selected line, empty for a collapsed caret. */
  selection: Rect[]
}

const TAB = 2 // the editor's tab-size

/** Start index of every line of `source`. */
export function lineStarts(source: string): number[] {
  const starts = [0]
  for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1)) starts.push(i + 1)
  return starts
}

/** 0-based line holding `index`, by binary search over `lineStarts`. */
export function lineOf(starts: number[], index: number): number {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= index) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Display columns of `text`: one per code point, tabs to the next stop. */
function columns(text: string): number {
  let col = 0
  for (const ch of text) col = ch === "\t" ? col + (TAB - (col % TAB)) : col + 1
  return col
}

/**
 * Where a caret and its selection sit over the textarea. Indexes past the end
 * of `source` (a remote edit not shown yet) are clamped to it.
 */
export function caretBox(
  source: string,
  starts: number[],
  anchor: number,
  head: number,
  m: EditorMetrics,
): CaretBox {
  const clamp = (i: number) => Math.max(0, Math.min(i, source.length))
  const point = (i: number) => {
    const line = lineOf(starts, i)
    return { line, col: columns(source.slice(starts[line], i)) }
  }
  const lineEnd = (line: number) =>
    line + 1 < starts.length ? starts[line + 1] - 1 : source.length
  const x = (col: number) => m.padLeft + col * m.charWidth
  const y = (line: number) => m.padTop + line * m.lineHeight

  const h = point(clamp(head))
  const a = clamp(anchor)
  const selection: Rect[] = []
  if (a !== clamp(head)) {
    const [from, to] = [point(Math.min(a, clamp(head))), point(Math.max(a, clamp(head)))]
    for (let line = from.line; line <= to.line; line++) {
      const start = line === from.line ? from.col : 0
      // A line selected through its end shows one more column for its newline.
      const end = line === to.line ? to.col : columns(source.slice(starts[line], lineEnd(line))) + 1
      if (end > start) selection.push({ x: x(start), y: y(line), w: (end - start) * m.charWidth })
    }
  }
  return { x: x(h.col), y: y(h.line), selection }
}
