// @vitest-environment happy-dom
import { describe, it, expect } from "vitest"
import { nextTick } from "vue"
import { mount } from "@vue/test-utils"
import RenameDialog from "./RenameDialog.vue"

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "")
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open")
}

async function open() {
  const w = mount(RenameDialog, {
    props: { name: "Cadrage", taken: ["Cadrage", "Build"] },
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

  it("emits the trimmed new name", async () => {
    const w = await open()
    await submit(w, "  Discovery ")
    expect(w.emitted("rename")).toEqual([["Discovery"]])
    w.unmount()
  })

  it("refuses a blank name or another Feature's", async () => {
    const w = await open()
    await submit(w, "   ")
    expect(w.find('[role="alert"]').text()).toBe("A Feature needs a name.")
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
})
