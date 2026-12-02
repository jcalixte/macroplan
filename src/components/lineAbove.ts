import type { Edit } from "./quotes"

/** The edit for ⇧Enter: a new line above the one the caret (or selection) starts
 *  on, indented like it, with the caret moved onto it. */
export function openLineAbove(source: string, start: number): Edit {
  const from = source.lastIndexOf("\n", start - 1) + 1
  const indent = /^[ \t]*/.exec(source.slice(from))![0]
  return { from, to: from, insert: indent + "\n", caret: from + indent.length }
}
