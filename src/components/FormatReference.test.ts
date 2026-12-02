// @vitest-environment happy-dom
import { describe, it, expect, afterEach, vi } from "vitest"
import { flushPromises, mount } from "@vue/test-utils"
import FormatReference from "./FormatReference.vue"
import referenceSource from "./FormatReference.vue?raw"
import { parseMacroplan } from "../model/parse"
import en from "../i18n/en/reference"
import { blockKeys } from "./completion"
import { chooseLocale } from "../i18n"
import fr from "../i18n/fr/reference"

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "")
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open")
}

const mountRef = () => mount(FormatReference, { props: { open: true }, attachTo: document.body })

describe("FormatReference", () => {
  afterEach(() => {
    chooseLocale(null)
    // Each mount is its own app, so useId repeats: drop the last one's dialog.
    document.body.innerHTML = ""
  })

  it("lists every key the completion popup knows, per block", async () => {
    const w = mountRef()
    await w.vm.$nextTick()
    expect(w.find("dialog").attributes("open")).toBeDefined()
    for (const [block, keys] of Object.entries(blockKeys())) {
      const section = w.find(`[data-block="${block}"]`)
      expect(section.exists()).toBe(true)
      const listed = section.findAll("tbody code").map((c) => c.text())
      expect(listed).toEqual(keys.map((k) => k.label))
    }
  })

  it("closes on Escape and on the backdrop", async () => {
    const w = mountRef()
    await w.find("dialog").trigger("cancel")
    await w.find("dialog").trigger("click")
    expect(w.emitted("close")).toHaveLength(2)
  })

  it("prints from its header", async () => {
    const calls: unknown[] = []
    const original = window.print
    window.print = () => calls.push(1)
    try {
      const w = mountRef()
      await w.find("button.print").trigger("click")
      expect(calls).toHaveLength(1)
    } finally {
      window.print = original
    }
  })

  it("prints the reference alone, at full height", () => {
    expect(referenceSource).toMatch(
      /@media print\s*\{[\s\S]*\.reference\[open\][\s\S]*max-height:\s*none/,
    )
  })

  it("copies a block's example and says so", async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
    try {
      const w = mountRef()
      const copy = w.find('[data-block="milestone"] button.copy')
      await copy.trigger("click")
      await flushPromises()
      expect(writeText).toHaveBeenCalledWith(en.blocks.milestone.example)
      expect(copy.text()).toBe(en.copied)
      expect(w.find('[aria-live="polite"]').text()).toContain(en.copied)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("says when the clipboard refuses", async () => {
    const writeText = vi.fn(async () => Promise.reject(new Error("denied")))
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } })
    try {
      const w = mountRef()
      const copy = w.find('[data-block="break"] button.copy')
      await copy.trigger("click")
      await flushPromises()
      expect(copy.text()).toBe(en.copyFailed)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("jumps to a block from its index, moving focus to its heading", async () => {
    Element.prototype.scrollIntoView ??= function () {}
    const w = mountRef()
    const jumps = w.findAll("nav.index button")
    expect(jumps.map((b) => b.text())).toEqual(
      ["feature", "step", "milestone", "break", "plan"].map(
        (b) => en.blocks[b as keyof typeof en.blocks].header,
      ),
    )
    await jumps[2]!.trigger("click")
    expect(document.activeElement).toBe(w.find('[data-block="milestone"] h3').element)
    expect(window.location.hash).toBe("")
    w.unmount()
  })

  it("sets the keys a rule names as code", () => {
    const w = mountRef()
    const terms = w.findAll('[data-block="milestone"] .pitfall code').map((c) => c.text())
    expect(terms).toEqual(["requires"])
    expect(w.find('[data-block="milestone"] .pitfall').text()).not.toContain("`")
  })

  it("lists each rule a block holds on its own line", () => {
    const w = mountRef()
    expect(w.findAll('[data-block="feature"] .note li')).toHaveLength(
      en.blocks.feature.notes.length,
    )
    expect(w.findAll('[data-block="feature"] .pitfall li')).toHaveLength(
      en.blocks.feature.pitfalls.length,
    )
    expect(w.find('[data-block="feature"] .pitfall .callout-list').classes()).toContain("several")
    expect(w.find('[data-block="milestone"] .callout-list').classes()).not.toContain("several")
  })

  it("shows only the callouts a block has something to say in", () => {
    const w = mountRef()
    expect(w.find('[data-block="milestone"] .note').exists()).toBe(false)
    expect(w.find('[data-block="plan"] .pitfall').exists()).toBe(false)
    expect(w.find('[data-block="feature"] .pitfall .callout-label').text()).toBe(en.pitfalls)
  })

  it("speaks French", async () => {
    chooseLocale("fr")
    const w = mountRef()
    await w.vm.$nextTick()
    expect(w.find("h2").text()).toBe(fr.title)
  })

  it("keeps long examples from widening the dialog past a phone's width", () => {
    // A grid item's min-width defaults to auto, so a wide <pre> would size its
    // column and push the close button off a narrow screen.
    expect(referenceSource).toMatch(/\.block\s*\{[^}]*min-width:\s*0/)
  })

  it("has examples that parse pasted together, in both languages", () => {
    for (const strings of [en, fr]) {
      const b = strings.blocks
      const all = [b.plan, b.feature, b.step, b.milestone, b.break].map((x) => x.example)
      expect(() => parseMacroplan(all.join("\n\n"))).not.toThrow()
    }
  })
})
