import { describe, it, expect } from "vitest"
import { openLineAbove } from "./lineAbove"

describe("⇧Enter opens a line above", () => {
  it("inserts an empty line above the caret's line and moves onto it", () => {
    expect(openLineAbove("a = 1\nb = 2", 9)).toEqual({
      from: 6,
      to: 6,
      insert: "\n",
      caret: 6,
    })
  })

  it("works on the first line", () => {
    expect(openLineAbove("a = 1", 3)).toEqual({ from: 0, to: 0, insert: "\n", caret: 0 })
  })

  it("keeps the line's indentation", () => {
    expect(openLineAbove("x = [\n  1,\n]", 9)).toEqual({
      from: 6,
      to: 6,
      insert: "  \n",
      caret: 8,
    })
  })

  it("opens above the line where a selection starts", () => {
    expect(openLineAbove("a = 1\nb = 2\nc = 3", 8)).toEqual({
      from: 6,
      to: 6,
      insert: "\n",
      caret: 6,
    })
  })
})
