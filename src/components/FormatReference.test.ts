// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from "vitest"
import { mount } from "@vue/test-utils"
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
  afterEach(() => chooseLocale(null))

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
