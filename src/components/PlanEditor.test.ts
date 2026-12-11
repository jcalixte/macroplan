// @vitest-environment happy-dom
import { describe, it, expect, beforeAll, vi } from "vitest"
import { nextTick } from "vue"
import { mount } from "@vue/test-utils"
import PlanEditor from "./PlanEditor.vue"
import { chooseLocale } from "../i18n"
import type { LongTextHint, VersionHint } from "../model/hints"

// happy-dom ships no canvas 2D context; measure() only needs measureText, so a
// tiny stub keeps onMounted from throwing without pulling in a canvas polyfill.
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => ({
    measureText: () => ({ width: 80 }),
    font: "",
  })) as unknown as HTMLCanvasElement["getContext"]
})

/** Mount with a working v-model so emitted edits flow back into the prop. */
function mountEditor(initial = "") {
  const wrapper = mount(PlanEditor, {
    props: {
      modelValue: initial,
      error: null,
      "onUpdate:modelValue": (v: string) => wrapper.setProps({ modelValue: v }),
    },
  })
  return wrapper
}

/** Type `text` into the textarea (caret at the end) and let the popup refresh. */
async function type(wrapper: ReturnType<typeof mountEditor>, text: string) {
  const ta = wrapper.find("textarea")
  const el = ta.element as HTMLTextAreaElement
  el.value = text
  el.selectionStart = el.selectionEnd = text.length
  await ta.trigger("input")
}

const lastEmit = (wrapper: ReturnType<typeof mountEditor>) => {
  const events = wrapper.emitted("update:modelValue")
  return events?.at(-1)?.[0] as string | undefined
}

describe("PlanEditor completion keys", () => {
  it("opens the popup as the author types a key prefix", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "t")
    expect(wrapper.find(".completion").exists()).toBe(true)
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toContain("title")
  })

  it("Tab accepts the selected item without navigating first", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "t")
    await wrapper.find("textarea").trigger("keydown", { key: "Tab" })
    expect(lastEmit(wrapper)).toBe("title = ")
    expect(wrapper.find(".completion").exists()).toBe(false)
  })

  it("Enter accepts the selected item without navigating first", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "t")
    await wrapper.find("textarea").trigger("keydown", { key: "Enter" })
    expect(lastEmit(wrapper)).toBe("title = ")
    expect(wrapper.find(".completion").exists()).toBe(false)
  })

  it("a fresh line stays closed, so Enter there is a newline", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "[[feature]]\n")
    expect(wrapper.find(".completion").exists()).toBe(false)
  })

  it("Ctrl+Space opens the keys on a bare line", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "[[feature]]\n")
    await wrapper.find("textarea").trigger("keydown", { key: " ", code: "Space", ctrlKey: true })
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toContain("name")
  })

  it("⌥+Space opens them too, though a Mac reports a non-breaking space", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "[[feature]]\n")
    await wrapper
      .find("textarea")
      .trigger("keydown", { key: "\u00a0", code: "Space", altKey: true })
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toContain("name")
    expect(lastEmit(wrapper)).toBe("[[feature]]\n")
  })

  it("Escape dismisses the popup so the next Enter is a newline, not an accept", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "t")
    await wrapper.find("textarea").trigger("keydown", { key: "Escape" })
    expect(wrapper.find(".completion").exists()).toBe(false)
    await wrapper.find("textarea").trigger("keydown", { key: "Enter" })
    // Popup is gone, so Enter accepts nothing — the value stays as typed.
    expect(lastEmit(wrapper)).toBe("t")
  })
})

describe("PlanEditor quotes", () => {
  /** Press `key` at the caret; true when the editor handled it itself. */
  function press(wrapper: ReturnType<typeof mountEditor>, key: string): boolean {
    const e = new KeyboardEvent("keydown", { key, cancelable: true })
    wrapper.find("textarea").element.dispatchEvent(e)
    return e.defaultPrevented
  }
  const caret = (wrapper: ReturnType<typeof mountEditor>) =>
    (wrapper.find("textarea").element as HTMLTextAreaElement).selectionStart

  it("closes the quote it opens, then completes inside the pair", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "[[feature]]\nstatus = ")
    expect(press(wrapper, '"')).toBe(true)
    expect(lastEmit(wrapper)).toBe('[[feature]]\nstatus = ""')
    expect(caret(wrapper)).toBe('[[feature]]\nstatus = "'.length)
    await nextTick()
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toContain("on-track")
    await wrapper.find("textarea").trigger("keydown", { key: "Enter" })
    expect(lastEmit(wrapper)).toBe('[[feature]]\nstatus = "on-track"')
  })

  it("types over the closing quote, and adds none while a string is still open", async () => {
    const wrapper = mountEditor()
    await type(wrapper, 'name = "Checkout')
    expect(press(wrapper, '"')).toBe(false)

    await type(wrapper, 'name = "Checkout"')
    const el = wrapper.find("textarea").element as HTMLTextAreaElement
    el.selectionStart = el.selectionEnd = 'name = "Checkout'.length
    expect(press(wrapper, '"')).toBe(true)
    expect(el.value).toBe('name = "Checkout"')
    expect(caret(wrapper)).toBe('name = "Checkout"'.length)
  })

  it("keeps filtering as a fresh value is typed into the pair", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "[[feature]]\nstatus = ")
    press(wrapper, '"')
    await nextTick()
    const el = wrapper.find("textarea").element as HTMLTextAreaElement
    el.value = '[[feature]]\nstatus = "of"'
    el.selectionStart = el.selectionEnd = el.value.length - 1
    await wrapper.find("textarea").trigger("input")
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toEqual(["off-track"])
  })

  it("stays closed while a word inside an existing value is edited, until asked", async () => {
    const wrapper = mountEditor()
    const ta = wrapper.find("textarea")
    const el = ta.element as HTMLTextAreaElement
    el.value = '[[feature]]\nstatus = "at-r"'
    el.selectionStart = el.selectionEnd = el.value.length - 1
    await ta.trigger("input")
    expect(wrapper.find(".completion").exists()).toBe(false)
    await ta.trigger("keydown", { key: " ", code: "Space", ctrlKey: true })
    expect(wrapper.findAll(".completion .label").map((el) => el.text())).toEqual(["at-risk"])
  })

  it("Backspace in an empty pair removes both quotes", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "name = ")
    press(wrapper, '"')
    expect(press(wrapper, "Backspace")).toBe(true)
    expect(lastEmit(wrapper)).toBe("name = ")
  })

  it("⌘Backspace on an empty line removes only its line break", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "a = 1\n")
    const e = new KeyboardEvent("keydown", { key: "Backspace", metaKey: true, cancelable: true })
    wrapper.find("textarea").element.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(lastEmit(wrapper)).toBe("a = 1")
    expect(caret(wrapper)).toBe(5)
  })

  it("⇧Enter opens a line above the caret's line", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "a = 1\nb = 2")
    const e = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, cancelable: true })
    wrapper.find("textarea").element.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    expect(lastEmit(wrapper)).toBe("a = 1\n\nb = 2")
    expect(caret(wrapper)).toBe(6)
  })

  it("⇧Enter opens a line even while suggestions are showing", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "a = 1\n[[")
    expect(wrapper.find(".completion").exists()).toBe(true)
    const e = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, cancelable: true })
    wrapper.find("textarea").element.dispatchEvent(e)
    await nextTick()
    expect(lastEmit(wrapper)).toBe("a = 1\n\n[[")
    expect(wrapper.find(".completion").exists()).toBe(false)
  })

  it("leaves a readonly source alone", async () => {
    const wrapper = mountEditor()
    await type(wrapper, "name = ")
    await wrapper.setProps({ readonly: true })
    expect(press(wrapper, '"')).toBe(false)
  })
})

describe("PlanEditor length hints", () => {
  const hint: LongTextHint = { id: "Search", field: "problem", length: 92, limit: 80 }

  it("lists each hint under the editor while the plan parses", async () => {
    const w = mountEditor()
    await w.setProps({ hints: [hint] })
    expect(w.find(".editor-hint li").text()).toBe(
      "Search: `problem` is 92 characters, keep it within 80",
    )
  })

  it("gives way to a parse error: the error is what needs fixing", async () => {
    const w = mountEditor()
    await w.setProps({ hints: [hint], error: "boom" })
    expect(w.find(".editor-hint").exists()).toBe(false)
    expect(w.find(".editor-error").exists()).toBe(true)
  })
})

describe("PlanEditor error lines", () => {
  const source = "a = 1\nb = 2\nc = 3\nd = 4\n"

  it("marks the lines the error points at in the gutter", async () => {
    const w = mountEditor(source)
    await w.setProps({ error: "boom", errorLines: [2, 4] })
    const wrong = w.findAll(".gutter-line.wrong").map((l) => l.text())
    expect(wrong).toEqual(["2", "4"])
    expect(w.findAll(".wrong-line")).toHaveLength(2)
  })

  it("names them in the error bar, and a click puts the caret on the line", async () => {
    const w = mountEditor(source)
    await w.setProps({ error: "boom", errorLines: [3] })
    const button = w.find(".editor-error .error-line")
    expect(button.text()).toBe("Line 3")
    await button.trigger("click")
    const el = w.find("textarea").element as HTMLTextAreaElement
    expect(el.selectionStart).toBe(source.indexOf("c = 3"))
    expect(w.find(".gutter-line.current").text()).toBe("3")
  })

  it("lists a handful and counts the rest", async () => {
    const w = mountEditor("\n".repeat(10))
    await w.setProps({ error: "boom", errorLines: [1, 2, 3, 4, 5, 6, 7] })
    expect(w.findAll(".editor-error .error-line")).toHaveLength(5)
    expect(w.find(".editor-error").text()).toContain("and 2 more")
  })

  it("marks nothing once the error is gone", async () => {
    const w = mountEditor(source)
    await w.setProps({ error: null, errorLines: [2] })
    expect(w.find(".gutter-line.wrong").exists()).toBe(false)
    expect(w.find(".wrong-line").exists()).toBe(false)
  })
})

describe("PlanEditor version hint", () => {
  const hint: VersionHint = { kind: "undeclared", latest: 3 }

  it("shows which version the plan is read as", async () => {
    const w = mountEditor()
    await w.setProps({ versionHint: hint })
    expect(w.find(".editor-version").text()).toBe(
      "Read as macroplan_version 3 (latest): no version declared, add `macroplan_version = 3` to pin it",
    )
  })

  it("names an older pinned version", async () => {
    const w = mountEditor()
    await w.setProps({ versionHint: { kind: "older", declared: 2, latest: 3 } })
    expect(w.find(".editor-version").text()).toBe("Read as macroplan_version 2: the latest is 3")
  })

  it("gives way to a parse error", async () => {
    const w = mountEditor()
    await w.setProps({ versionHint: hint, error: "boom" })
    expect(w.find(".editor-version").exists()).toBe(false)
  })
})

describe("PlanEditor in a shared Library", () => {
  it("is readonly when asked", async () => {
    const w = mountEditor("title = 'x'")
    expect(w.find("textarea").attributes("readonly")).toBeUndefined()
    await w.setProps({ readonly: true })
    expect((w.find("textarea").element as HTMLTextAreaElement).readOnly).toBe(true)
  })

  it("emits undo and redo in custom history", async () => {
    const w = mountEditor("a")
    const ta = w.find("textarea")
    // Native history: the browser keeps its own undo, nothing is emitted.
    await ta.trigger("keydown", { key: "z", ctrlKey: true })
    expect(w.emitted("undo")).toBeUndefined()

    await w.setProps({ history: "custom" })
    const keys = [
      { key: "z", ctrlKey: true },
      { key: "z", metaKey: true },
      { key: "Z", metaKey: true, shiftKey: true },
      { key: "y", ctrlKey: true },
    ]
    const prevented: boolean[] = []
    for (const k of keys) {
      const e = new KeyboardEvent("keydown", { ...k, cancelable: true })
      ta.element.dispatchEvent(e)
      prevented.push(e.defaultPrevented)
    }
    expect(w.emitted("undo")).toHaveLength(2)
    expect(w.emitted("redo")).toHaveLength(2)
    expect(prevented).toEqual([true, true, true, true])

    const menuUndo = new InputEvent("beforeinput", { inputType: "historyUndo", cancelable: true })
    ta.element.dispatchEvent(menuUndo)
    expect(menuUndo.defaultPrevented).toBe(true)
    expect(w.emitted("undo")).toHaveLength(3)
  })
})

describe("remote carets", () => {
  const bob = {
    clientId: 7,
    name: "Bob Ray",
    color: "#fcd34d",
    picture: null,
    anchor: 3,
    head: 9,
    movedAt: 1,
  }

  it("draws another Colleague's caret, selection and first name, hidden from readers", () => {
    const wrapper = mount(PlanEditor, {
      props: { modelValue: "ab\ncdef\nghij", error: null, carets: [bob] },
    })
    const layer = wrapper.find(".remote")
    expect(layer.attributes("aria-hidden")).toBe("true")
    expect(wrapper.findAll(".remote-selection")).toHaveLength(2)
    const caret = wrapper.find(".remote-caret")
    expect(caret.classes()).toContain("named")
    expect(caret.text()).toBe("Bob")
    expect(caret.attributes("style")).toContain("--who-ink: #111827")
  })

  it("folds the name a moment after the caret stops", async () => {
    vi.useFakeTimers()
    try {
      const wrapper = mount(PlanEditor, {
        props: { modelValue: "ab\ncdef", error: null, carets: [bob] },
      })
      vi.advanceTimersByTime(2000)
      await nextTick()
      expect(wrapper.find(".remote-caret").classes()).not.toContain("named")
      await wrapper.setProps({ carets: [{ ...bob, head: 4, movedAt: 2 }] })
      expect(wrapper.find(".remote-caret").classes()).toContain("named")
    } finally {
      vi.useRealTimers()
    }
  })

  it("puts the Colleague's photo in the flag when they have one", () => {
    const face = "https://lh3.googleusercontent.com/a/bob=s96-c"
    const wrapper = mount(PlanEditor, {
      props: { modelValue: "ab", error: null, carets: [{ ...bob, picture: face }] },
    })
    expect(wrapper.find(".remote-flag img").attributes("src")).toBe(face)
    expect(wrapper.find(".remote-flag").text()).toBe("Bob")
  })

  it("draws nothing without carets", () => {
    const wrapper = mount(PlanEditor, { props: { modelValue: "ab", error: null } })
    expect(wrapper.find(".remote").exists()).toBe(false)
  })
})

describe("PlanEditor in French", () => {
  it("words its hints, label and completion details in French", async () => {
    chooseLocale("fr")
    try {
      const w = mountEditor()
      await w.setProps({ hints: [{ id: "Search", field: "problem", length: 92, limit: 80 }] })
      expect(w.find("textarea").attributes("aria-label")).toBe("Source TOML du Macroplan")
      expect(w.find(".editor-hint").text()).toContain("Trop long pour une ligne")
      expect(w.find(".editor-hint li").text()).toContain("fait 92\u00a0caractères")
      await type(w, "t")
      const title = w.findAll(".completion li").find((li) => li.find(".label").text() === "title")
      expect(title?.find(".detail").text()).toBe("titre du plan")
    } finally {
      chooseLocale(null)
    }
  })
})

describe("PlanEditor line numbers", () => {
  const numbers = (wrapper: ReturnType<typeof mountEditor>) =>
    wrapper.findAll(".gutter-line").map((el) => el.text())

  it("numbers every line, the empty one after a final newline too, hidden from readers", () => {
    const wrapper = mountEditor('title = "Q1"\n\n[[feature]]\n')
    expect(numbers(wrapper)).toEqual(["1", "2", "3", "4"])
    expect(wrapper.find(".gutter").attributes("aria-hidden")).toBe("true")
  })

  it("follows edits", async () => {
    const wrapper = mountEditor("a = 1")
    await type(wrapper, "a = 1\nb = 2\nc = 3")
    expect(numbers(wrapper)).toEqual(["1", "2", "3"])
  })

  it("marks the caret's line as current", async () => {
    const wrapper = mountEditor("a = 1\nb = 2\nc = 3")
    const ta = wrapper.find("textarea")
    const el = ta.element as HTMLTextAreaElement
    el.selectionStart = el.selectionEnd = 8 // inside "b = 2"
    await ta.trigger("keyup", { key: "ArrowDown" })
    expect(wrapper.find(".gutter-line.current").text()).toBe("2")
  })

  it("scrolls with the source", async () => {
    const wrapper = mountEditor("a\n".repeat(200))
    const ta = wrapper.find("textarea")
    ;(ta.element as HTMLTextAreaElement).scrollTop = 120
    await ta.trigger("scroll")
    const style = wrapper.find(".gutter-lines").attributes("style")
    expect(style).toContain("translateY(-120px)")
  })

  it("widens for the digits the last line needs, never narrower than two", () => {
    expect(mountEditor("a").find(".gutter").attributes("style")).toContain("--digits: 2")
    expect(mountEditor("a\n".repeat(150)).find(".gutter").attributes("style")).toContain(
      "--digits: 3",
    )
  })
})

describe("PlanEditor rename", () => {
  const CADRAGE = { kind: "feature", name: "Canada · Cadrage" } as const
  const SOURCE = `[[feature]]
name = "Canada · Cadrage"
start = 2026-12-07

[[step]]
feature = "Canada · Cadrage"
name = "Brief métier"
weeks = 1
`

  function at(wrapper: ReturnType<typeof mountEditor>, offset: number) {
    const el = wrapper.find("textarea").element as HTMLTextAreaElement
    el.setSelectionRange(offset, offset)
    return el
  }

  it("names what the caret is on", () => {
    const wrapper = mountEditor(SOURCE)
    at(wrapper, SOURCE.indexOf("Brief"))
    expect(wrapper.vm.targetAtCaret()).toEqual({
      kind: "step",
      feature: "Canada · Cadrage",
      name: "Brief métier",
    })
    at(wrapper, 0)
    expect(wrapper.vm.targetAtCaret()).toEqual({ kind: "feature", name: "Canada · Cadrage" })
  })

  it("renames the Feature and its Steps' `feature` in one edit", async () => {
    const wrapper = mountEditor(SOURCE)
    const el = at(wrapper, SOURCE.indexOf("Cadrage"))
    expect(wrapper.vm.rename(CADRAGE, "Canada · Discovery")).toBe(true)
    await nextTick()
    expect(wrapper.emitted("update:modelValue")).toHaveLength(1)
    const renamed = SOURCE.replaceAll("Canada · Cadrage", "Canada · Discovery")
    expect(lastEmit(wrapper)).toBe(renamed)
    // The caret stays in the renamed value, before its closing quote.
    expect(el.selectionStart).toBe(renamed.indexOf('"\nstart'))
    expect(wrapper.find(".completion").exists()).toBe(false)
  })

  it("edits the source even when focus is held elsewhere, as by a modal dialog", async () => {
    const wrapper = mountEditor(SOURCE)
    at(wrapper, 0)
    const field = document.createElement("input")
    document.body.append(field)
    field.focus()
    // Focus stays in the field; execCommand would edit it and report success.
    vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(() => {})
    const exec = vi.fn(() => true)
    Object.defineProperty(document, "execCommand", { value: exec, configurable: true })
    try {
      expect(wrapper.vm.rename(CADRAGE, "Discovery")).toBe(true)
      await nextTick()
      expect(exec).not.toHaveBeenCalled()
      expect(lastEmit(wrapper)).toBe(SOURCE.replaceAll("Canada · Cadrage", "Discovery"))
    } finally {
      vi.restoreAllMocks()
      delete (document as { execCommand?: unknown }).execCommand
      field.remove()
    }
  })

  it("does nothing when read-only", () => {
    const wrapper = mountEditor(SOURCE)
    wrapper.setProps({ readonly: true })
    return nextTick().then(() => {
      expect(wrapper.vm.rename(CADRAGE, "X")).toBe(false)
      expect(wrapper.emitted("update:modelValue")).toBeUndefined()
    })
  })
})
