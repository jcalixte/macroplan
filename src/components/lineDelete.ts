import type { Edit } from "./quotes"

/** The edit for ⌘Backspace at the start of a line, or null to let the browser
 *  delete to the line start as usual. With nothing before the caret on its line,
 *  macOS would swallow the line above too; this removes only the line break. */
export function deleteToLineStart(source: string, start: number, end: number): Edit | null {
  if (start !== end || source[start - 1] !== "\n") return null
  return { from: start - 1, to: start, insert: "", caret: start - 1 }
}
