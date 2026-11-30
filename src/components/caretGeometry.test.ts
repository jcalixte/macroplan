import { describe, it, expect } from "vitest"
import { caretBox, lineStarts } from "./caretGeometry"

const M = { charWidth: 10, lineHeight: 20, padLeft: 16, padTop: 14 }
const box = (src: string, anchor: number, head = anchor) =>
  caretBox(src, lineStarts(src), anchor, head, M)

describe("lineStarts", () => {
  it("finds the start of every line", () => {
    expect(lineStarts("ab\ncd\n")).toEqual([0, 3, 6])
    expect(lineStarts("")).toEqual([0])
  })
})

describe("caretBox", () => {
  it("places a collapsed caret by line and column", () => {
    expect(box("title\nname = 1", 9)).toEqual({ x: 16 + 3 * 10, y: 14 + 20, selection: [] })
  })

  it("expands a tab to the next stop of 2", () => {
    expect(box("a\tb", 3).x).toBe(16 + 3 * 10)
  })

  it("counts a surrogate pair as one column", () => {
    expect(box("🙂x", 3).x).toBe(16 + 2 * 10)
  })

  it("clamps an index past the end of the source", () => {
    expect(box("ab", 9)).toEqual({ x: 16 + 20, y: 14, selection: [] })
  })

  it("draws one rect per line, through each newline, in either direction", () => {
    const src = "abc\nde\nfgh"
    const forward = box(src, 1, 8)
    expect(forward.selection).toEqual([
      { x: 26, y: 14, w: 30 }, // "bc" + newline
      { x: 16, y: 34, w: 30 }, // "de" + newline
      { x: 16, y: 54, w: 10 }, // "f"
    ])
    expect(forward).toMatchObject({ x: 26, y: 54 })
    const backward = box(src, 8, 1)
    expect(backward.selection).toEqual(forward.selection)
    expect(backward).toMatchObject({ x: 26, y: 14 })
  })
})
