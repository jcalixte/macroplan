import { describe, it, expect } from "vitest"
import { deleteToLineStart } from "./lineDelete"

describe("⌘Backspace at a line start", () => {
  it("removes only the line break of an empty line", () => {
    expect(deleteToLineStart("a = 1\n\nb = 2", 6, 6)).toEqual({
      from: 5,
      to: 6,
      insert: "",
      caret: 5,
    })
  })

  it("removes only the line break before a line's text", () => {
    expect(deleteToLineStart("a = 1\nb = 2", 6, 6)).toEqual({
      from: 5,
      to: 6,
      insert: "",
      caret: 5,
    })
  })

  it("leaves the browser to delete text before the caret", () => {
    expect(deleteToLineStart("a = 1\nb = 2", 9, 9)).toBeNull()
  })

  it("leaves the first line and selections to the browser", () => {
    expect(deleteToLineStart("a = 1", 0, 0)).toBeNull()
    expect(deleteToLineStart("a = 1\n\nb", 5, 7)).toBeNull()
  })
})
