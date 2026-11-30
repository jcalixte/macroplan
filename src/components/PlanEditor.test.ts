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
