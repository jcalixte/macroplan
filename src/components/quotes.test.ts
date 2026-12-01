import { describe, it, expect } from "vitest"
import { deleteQuotePair, typeQuote, type Edit } from "./quotes"

/** Split a `|`-marked string into (source, caret offset). */
function atCaret(marked: string): [string, number] {
  const caret = marked.indexOf("|")
  return [marked.slice(0, caret) + marked.slice(caret + 1), caret]
}

/** The `|`-marked source after `edit`, or null when there is none. */
function applied(source: string, edit: Edit | null): string | null {
  if (!edit) return null
  const value = source.slice(0, edit.from) + edit.insert + source.slice(edit.to)
  return value.slice(0, edit.caret) + "|" + value.slice(edit.caret)
}

/** The result of typing `"` at the marker, or null for a plain insert. */
function typed(marked: string): string | null {
  const [source, caret] = atCaret(marked)
  return applied(source, typeQuote(source, caret, caret))
}

function backspaced(marked: string): string | null {
  const [source, caret] = atCaret(marked)
  return applied(source, deleteQuotePair(source, caret, caret))
}

describe("typing a double quote", () => {
  it("closes the string it opens", () => {
    expect(typed("name = |")).toBe('name = "|"')
    expect(typed("name = |\nstart = 2026-01-05")).toBe('name = "|"\nstart = 2026-01-05')
    expect(typed("requires = [|]")).toBe('requires = ["|"]')
    expect(typed('requires = ["A", |]')).toBe('requires = ["A", "|"]')
  })

  it("types over the closing quote already there", () => {
    expect(typed('name = "Checkout|"')).toBe('name = "Checkout"|')
  })

  it("adds no second quote when retyping a string's last word", () => {
    expect(typed('name = "Checkout flow|')).toBeNull()
    expect(typed('name = "Checkout| flow')).toBeNull()
  })

  it("leaves escaped quotes and comments alone", () => {
    expect(typed('name = "Say \\"hi\\|"')).toBeNull()
    expect(typed('name = "Say \\"hi\\"|"')).toBe('name = "Say \\"hi\\""|')
    expect(typed("# a comment |")).toBeNull()
    expect(typed('name = "A" # note |')).toBeNull()
  })

  it("does not pair against a word or another quote", () => {
    expect(typed("name = Checkout|")).toBeNull()
    expect(typed("name = |Checkout")).toBeNull()
    expect(typed('name = ""|')).toBeNull()
  })

  it("leaves a selection to the browser", () => {
    expect(typeQuote("name = abc", 7, 10)).toBeNull()
  })
})

describe("backspace inside an empty pair", () => {
  it("removes both quotes", () => {
    expect(backspaced('name = "|"')).toBe("name = |")
  })

  it("keeps a closing quote that ends a string", () => {
    expect(backspaced('name = "A"|"')).toBeNull()
    expect(backspaced('name = "A|"')).toBeNull()
  })
})
