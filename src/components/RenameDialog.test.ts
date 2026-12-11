// @vitest-environment happy-dom
import { describe, it, expect } from "vitest"
import { nextTick } from "vue"
import { mount } from "@vue/test-utils"
import RenameDialog from "./RenameDialog.vue"
import type { Target } from "../model/rename"

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "")
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open")
}

async function open(target: Target = { kind: "feature", name: "Cadrage" }) {
  const w = mount(RenameDialog, {
    props: { target, taken: (to: string) => to === "Build" },
    attachTo: document.body,
  })
  await nextTick()
  await nextTick()
  return w
}

async function submit(w: Awaited<ReturnType<typeof open>>, value: string) {
  await w.find("input").setValue(value)
  await w.find("form").trigger("submit")
}

describe("RenameDialog", () => {
  it("starts on the current name", async () => {
    const w = await open()
    expect((w.find("input").element as HTMLInputElement).value).toBe("Cadrage")
    w.unmount()
  })

  it("closes, handing focus back, before it emits the trimmed new name", async () => {
    const w = await open()
    const dialog = w.find("dialog").element as HTMLDialogElement
    let openAtEmit: boolean | undefined
    await w.setProps({ onRename: () => (openAtEmit = dialog.open) })
    await submit(w, "  Discovery ")
    expect(w.emitted("rename")).toEqual([["Discovery"]])
    expect(openAtEmit).toBe(false)
    w.unmount()
  })

  it("refuses a blank name or another Feature's", async () => {
    const w = await open()
    await submit(w, "   ")
    expect(w.find('[role="alert"]').text()).toBe("A name can’t be blank.")
    await submit(w, "Build")
    expect(w.find('[role="alert"]').text()).toContain("“Build”")
    expect(w.emitted("rename")).toBeUndefined()
    w.unmount()
  })

  it("just closes when the name is unchanged", async () => {
    const w = await open()
    await submit(w, "Cadrage")
    expect(w.emitted("rename")).toBeUndefined()
    expect(w.emitted("close")).toHaveLength(1)
    w.unmount()
  })

  it("shows a Step with its Feature and checks its name within it", async () => {
    const w = await open({ kind: "step", feature: "Payments", name: "Design" })
    expect(w.find("h3").text()).toBe("Rename Step")
    expect(w.find(".from").text()).toBe("Payments › Design")
    await submit(w, "Build")
    expect(w.find('[role="alert"]').text()).toContain("Another Step of this Feature")
    w.unmount()
  })

  it("lets a Milestone take any name", async () => {
    const w = await open({ kind: "milestone", name: "Go", index: 0 })
    await submit(w, "Build")
    expect(w.emitted("rename")).toEqual([["Build"]])
    w.unmount()
  })
})
