// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { areaExportFilename, exportFilename, usePngExport } from "./usePngExport"

describe("exportFilename", () => {
  it("slugifies the plan title into a .png name", () => {
    expect(exportFilename("Q3 — Checkout revamp")).toBe("macroplan-q3-checkout-revamp.png")
  })

  it("collapses runs of punctuation/space and trims edge dashes", () => {
    expect(exportFilename("  Hello, World!!  ")).toBe("macroplan-hello-world.png")
  })

  it("falls back to a generic name when the title has no usable characters", () => {
    expect(exportFilename("")).toBe("macroplan-plan.png")
    expect(exportFilename("—— ··")).toBe("macroplan-plan.png")
  })
})

describe("sharePng", () => {
  const el = () => document.createElement("div")

  beforeEach(() => {
    vi.doMock("html-to-image", () => ({
      toBlob: async () => new Blob(["png"], { type: "image/png" }),
    }))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock("html-to-image")
  })

  function stubNavigator(share: (d: ShareData) => Promise<void>) {
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn(share) })
  }

  it("hands a named PNG file to the system share sheet", async () => {
    stubNavigator(async () => {})
    const { sharePng, toast } = usePngExport()
    await sharePng(el(), "macroplan-q3.png", "Q3")
    const data = vi.mocked(navigator.share).mock.calls[0][0]!
    expect(data.files![0].name).toBe("macroplan-q3.png")
    expect(data.files![0].type).toBe("image/png")
    expect(data.title).toBe("Q3")
    expect(toast.value).toBeNull()
  })

  it("stays quiet when the reader dismisses the share sheet", async () => {
    stubNavigator(async () => {
      throw new DOMException("cancelled", "AbortError")
    })
    const { sharePng, toast } = usePngExport()
    await sharePng(el(), "a.png", "A")
    expect(toast.value).toBeNull()
  })

  it("says so when sharing fails", async () => {
    stubNavigator(async () => {
      throw new DOMException("no gesture", "NotAllowedError")
    })
    const { sharePng, toast } = usePngExport()
    await sharePng(el(), "a.png", "A")
    expect(toast.value?.kind).toBe("err")
  })
})

describe("render target", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock("html-to-image")
  })

  it("captures an offscreen clone so the on-screen plan never shifts", async () => {
    const live = document.createElement("div")
    live.className = "export-root"
    live.textContent = "plan"
    document.body.append(live)
    let captured: HTMLElement | undefined
    let liveClassDuringRender = ""
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        captured = node
        liveClassDuringRender = live.className
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn(async () => {}) })
    const { sharePng } = usePngExport()
    await sharePng(live, "a.png", "A")
    expect(captured).not.toBe(live)
    expect(captured?.classList.contains("exporting")).toBe(true)
    expect(captured?.textContent).toBe("plan")
    expect(liveClassDuringRender).toBe("export-root")
    expect(captured?.isConnected).toBe(false)
    live.remove()
  })

  it("renders the plan at 100% whatever the reader's grid zoom", async () => {
    const live = document.createElement("div")
    live.innerHTML = '<div class="macroplan" style="--area-w: 2rem; zoom: 1.5">grid</div>'
    let zoom: string | undefined
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        zoom = node.querySelector<HTMLElement>(".macroplan")!.style.zoom
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn(async () => {}) })
    await usePngExport().sharePng(live, "a.png", "A")
    expect(zoom).toBe("")
    expect(live.querySelector<HTMLElement>(".macroplan")!.style.zoom).toBe("1.5")
  })

  it("draws unfolded rows at once, not at the start of their fade-in", async () => {
    const live = document.createElement("div")
    live.innerHTML = '<div class="row unfolding">Vendor contract</div>'
    let html = ""
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        html = node.innerHTML
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn(async () => {}) })
    await usePngExport().sharePng(live, "a.png", "A")
    expect(html).toBe('<div class="row">Vendor contract</div>')
    expect(live.querySelector(".row.unfolding")).not.toBeNull()
  })

  it("leaves live presence and its photos out of the image", async () => {
    const live = document.createElement("div")
    live.innerHTML =
      '<div class="macroplan">Payments<span class="presence-chip">' +
      '<img src="https://lh3.googleusercontent.com/a/x">Ada</span></div>'
    let html = ""
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        html = node.innerHTML
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    vi.stubGlobal("navigator", { ...navigator, canShare: () => true, share: vi.fn(async () => {}) })
    await usePngExport().sharePng(live, "a.png", "A")
    expect(html).toBe('<div class="macroplan">Payments</div>')
    expect(live.querySelector(".presence-chip")).not.toBeNull()
  })
})

describe("areaExportFilename", () => {
  it("names an Area export after plan and Area", () =>
    expect(areaExportFilename("Q3 Rollout", "Change management")).toBe(
      "macroplan-q3-rollout-change-management.png",
    ))
  it("falls back to plan when the title slugs to nothing", () =>
    expect(areaExportFilename("", "Comms")).toBe("macroplan-plan-comms.png"))
  it("falls back to area when the Area slugs to nothing", () =>
    expect(areaExportFilename("Q3", "🚀")).toBe("macroplan-q3-area.png"))
})

describe("lazy target", () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock("html-to-image")
  })

  it("resolves a lazy target inside the clipboard write", async () => {
    const el = document.createElement("div")
    el.textContent = "area"
    let captured: HTMLElement | undefined
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        captured = node
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    const write = vi.fn(async (items: ClipboardItem[]) => {
      await items[0].getType("image/png")
    })
    vi.stubGlobal("navigator", { ...navigator, clipboard: { write } })
    vi.stubGlobal(
      "ClipboardItem",
      class {
        items: Record<string, Promise<Blob>>
        constructor(items: Record<string, Promise<Blob>>) {
          this.items = items
        }
        getType(t: string) {
          return this.items[t]
        }
      },
    )
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let resolved = false
    const { copyPng } = usePngExport()
    const p = copyPng(async () => {
      await gate
      resolved = true
      return el
    })
    expect(write).toHaveBeenCalledTimes(1)
    expect(resolved).toBe(false)
    release()
    await p
    expect(resolved).toBe(true)
    expect(captured?.textContent).toBe("area")
    expect(captured).not.toBe(el)
  })

  it("downloads from a lazy target", async () => {
    const el = document.createElement("div")
    el.textContent = "area"
    let captured: HTMLElement | undefined
    vi.doMock("html-to-image", () => ({
      toBlob: async (node: HTMLElement) => {
        captured = node
        return new Blob(["png"], { type: "image/png" })
      },
    }))
    URL.createObjectURL = vi.fn(() => "blob:x")
    URL.revokeObjectURL = vi.fn()
    const { downloadPng } = usePngExport()
    await downloadPng(() => Promise.resolve(el), "x.png")
    expect(captured).not.toBe(el)
    expect(captured?.textContent).toBe("area")
  })
})
