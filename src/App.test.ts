// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { mount, enableAutoUnmount, flushPromises } from "@vue/test-utils"
import { computed, defineComponent, h, nextTick, ref } from "vue"

// downloadSource performs a real DOM/Blob download; mock it so we can assert
// the wiring without touching the filesystem. sourceFilename stays real.
vi.mock("./composables/useSourceExport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./composables/useSourceExport")>()
  return { ...actual, downloadSource: vi.fn() }
})

// The renderer needs a real layout engine; stub it so an export can settle.
vi.mock("html-to-image", () => ({ toBlob: vi.fn(async () => new Blob(["png"])) }))

import App from "./App.vue"
import appSource from "./App.vue?raw"
import { toBlob } from "html-to-image"
import type { Command } from "./components/CommandPalette.vue"
import type { Target } from "./model/rename"
import type { Plan } from "./model/types"
import { downloadSource } from "./composables/useSourceExport"
import { SAMPLE_PLAN } from "./data/sample"
import { useDerivedPlan } from "./library/derive"
import { LIBRARY_KEY, type Library, type SharedState } from "./library/types"
import type { Person } from "./library/presenceView"
import { chooseLocale, locale } from "./i18n"
import { planLink, planFromHash } from "./library/planLink"

// The editor lazy-loads Shiki and the grid is heavy; neither is under test here.
const stubs = { PlanEditor: true, MacroplanGrid: true }

function mountApp() {
  return mount(App, { global: { stubs } })
}

// dropdown links = one <a> per plan, then "New plan" and "Download .toml".
function dropdownLinks(w: ReturnType<typeof mountApp>) {
  return w.findAll(".dropdown-content li a")
}

beforeEach(() => localStorage.clear())
// The keyboard layer listens on window; a leftover App would claim keys first.
enableAutoUnmount(afterEach)

// happy-dom lacks the modal API the palette's <dialog> uses.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute("open", "")
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute("open")
}

describe("App — plan library wiring", () => {
  it("shows the active plan name in the header switcher", () => {
    expect(mountApp().text()).toContain("Q3 — Checkout revamp")
  })

  it("creates a new plan from the dropdown", async () => {
    const w = mountApp()
    expect(dropdownLinks(w)).toHaveLength(3) // 1 plan + New + Download
    await dropdownLinks(w)[1].trigger("click") // New plan
    await nextTick()
    expect(dropdownLinks(w)).toHaveLength(4) // 2 plans + New + Download
  })

  it("archives a plan from its switcher row at once, and Undo brings it back", async () => {
    const w = mountApp()
    await dropdownLinks(w)[1].trigger("click") // New → 2 plans
    await nextTick()
    const rows = () => w.findAll(".dropdown-content button.archive")
    expect(rows()).toHaveLength(2)

    await rows()[0].trigger("click") // the sample, not the open plan
    await nextTick()
    expect(rows()).toHaveLength(1)
    expect(w.find(".undo").text()).toContain("Archived “Q3 — Checkout revamp”")

    await w.find(".undo button").trigger("click")
    await nextTick()
    expect(rows()).toHaveLength(2)
    expect(w.find(".undo").exists()).toBe(false)
    expect(w.text()).toContain("Q3 — Checkout revamp")
  })

  it("has no confirm dialog and no archive button in the header", () => {
    const w = mountApp()
    expect(w.find(".modal").exists()).toBe(false)
    expect(w.find('header > button[aria-label^="Archive"]').exists()).toBe(false)
  })

  it("undoing the archive of the only plan leaves just that plan, not the re-seeded sample", async () => {
    const w = mountApp()
    await w.find(".dropdown-content button.archive").trigger("click")
    await nextTick()
    expect(dropdownLinks(w)).toHaveLength(3) // never empty: sample re-seeded
    await w.find(".undo button").trigger("click")
    await nextTick()
    expect(dropdownLinks(w)).toHaveLength(3) // the original back, the seed gone
  })

  it("shows the archived plan in the switcher and restores it from there", async () => {
    const w = mountApp()
    await dropdownLinks(w)[1].trigger("click") // New → 2 plans
    await nextTick()
    expect(w.find(".dropdown-content .restore").exists()).toBe(false)
    await w.findAll(".dropdown-content button.archive")[0].trigger("click")
    await nextTick()
    expect(w.find(".dropdown-content .archived-name").text()).toBe("Q3 — Checkout revamp")
    await w.find(".dropdown-content .restore").trigger("click")
    await nextTick()
    expect(w.find(".dropdown-content .restore").exists()).toBe(false)
    expect(w.findAll(".dropdown-content button.archive")).toHaveLength(2)
  })

  it("warns when archiving pushes the previous plan out for good", async () => {
    const w = mountApp()
    await dropdownLinks(w)[1].trigger("click")
    await nextTick()
    await dropdownLinks(w)[2].trigger("click") // New → 3 plans
    await nextTick()
    const rows = () => w.findAll(".dropdown-content button.archive")
    await rows()[0].trigger("click")
    await nextTick()
    await rows()[0].trigger("click")
    await nextTick()
    expect(w.find(".undo").text()).toContain(
      "“Q3 — Checkout revamp” was permanently removed from the Archive.",
    )
  })

  it("wires the dropdown .toml download to downloadSource with the active source and a .toml name", async () => {
    const w = mountApp()
    await dropdownLinks(w)[2].trigger("click") // Download .toml (1 plan → index 2)
    expect(downloadSource).toHaveBeenCalledOnce()
    const [src, filename] = (downloadSource as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(src).toBe(SAMPLE_PLAN)
    expect(filename).toBe("macroplan-q3-checkout-revamp.toml")
  })
})

describe("App — keyboard layer", () => {
  // Global shortcuts listen on window; dispatch there with the event's target
  // defaulting to the body (outside any text field).
  function press(init: KeyboardEventInit, target: EventTarget = document.body) {
    const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(e)
    return e
  }
  const ctrl = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }

  it("switches panes with 1/2/3 by physical key, leaving Alt+digit to the browser", async () => {
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    press({ key: "&", code: "Digit1" }) // AZERTY: the 1 key types & unshifted
    await nextTick()
    expect(w.find('[aria-keyshortcuts="1"]').attributes("aria-pressed")).toBe("true")
    const tabSwitch = press({ key: "3", code: "Digit3", altKey: true })
    await nextTick()
    expect(tabSwitch.defaultPrevented).toBe(false)
    expect(w.find('[aria-keyshortcuts="1"]').attributes("aria-pressed")).toBe("true")
    press({ key: "3", code: "Digit3" })
    await nextTick()
    expect(w.find('[aria-keyshortcuts="3"]').attributes("aria-pressed")).toBe("true")
    press({ key: "2", code: "Digit2" }) // back to the default for later tests
  })

  it("creates a plan on N and cycles plans with ] and [", async () => {
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    press({ key: "n" })
    await nextTick()
    expect(dropdownLinks(w)).toHaveLength(4)
    expect(w.find(".dropdown .btn").text()).toContain("Untitled")
    press({ key: "]" })
    await nextTick()
    expect(w.find(".dropdown .btn").text()).toContain("Q3 — Checkout revamp")
    press({ key: "[" })
    await nextTick()
    expect(w.find(".dropdown .btn").text()).toContain("Untitled")
  })

  it("ignores bare-letter shortcuts while typing in a field", async () => {
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    const field = document.createElement("textarea")
    document.body.append(field)
    press({ key: "n" }, field)
    await nextTick()
    expect(dropdownLinks(w)).toHaveLength(3)
    field.remove()
  })

  it("leaves Mod+S to the browser", async () => {
    vi.mocked(downloadSource).mockClear()
    mount(App, { global: { stubs }, attachTo: document.body })
    const e = press({ key: "s", ...ctrl })
    expect(e.defaultPrevented).toBe(false)
    expect(downloadSource).not.toHaveBeenCalled()
  })

  it("downloads the .toml on S, but not while typing in a field", async () => {
    vi.mocked(downloadSource).mockClear()
    mount(App, { global: { stubs }, attachTo: document.body })
    const field = document.createElement("textarea")
    document.body.append(field)
    press({ key: "s" }, field)
    expect(downloadSource).not.toHaveBeenCalled()
    const e = press({ key: "s" })
    expect(e.defaultPrevented).toBe(true)
    expect(downloadSource).toHaveBeenCalledOnce()
    field.remove()
  })

  it("opens the palette on Mod+K, on Alt+K by physical key, and on ?", async () => {
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    const palette = w.findComponent({ name: "CommandPalette" })
    press({ key: "˚", code: "KeyK", altKey: true })
    await nextTick()
    expect(palette.props("open")).toBe(true)
    palette.vm.$emit("close")
    await nextTick()
    press({ key: "k", ...ctrl })
    await nextTick()
    expect(palette.props("open")).toBe(true)
    palette.vm.$emit("close")
    await nextTick()
    press({ key: "?", shiftKey: true })
    await nextTick()
    expect(palette.props("open")).toBe(true)
  })
})

describe("App — rename", () => {
  const targetAtCaret = vi.fn<() => Target | null>()
  const rename = vi.fn<(target: Target, to: string) => boolean>()
  // A stand-in editor: a textarea, and the two calls the rename goes through.
  const EditorStub = defineComponent({
    setup(_, { expose }) {
      expose({ focus: () => {}, targetAtCaret, rename })
      return () => h("textarea", { class: "editor-stub" })
    },
  })
  const mountWithEditor = () =>
    mount(App, {
      global: { stubs: { ...stubs, PlanEditor: EditorStub } },
      attachTo: document.body,
    })
  const f2 = (target: EventTarget) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "F2", bubbles: true, cancelable: true }),
    )
  const CADRAGE: Target = { kind: "feature", name: "Canada · Cadrage" }

  beforeEach(() => {
    targetAtCaret.mockReset()
    rename.mockReset().mockReturnValue(true)
  })

  it("asks for a new name on F2, even mid-typing, and renames through the editor", async () => {
    targetAtCaret.mockReturnValue(CADRAGE)
    const w = mountWithEditor()
    f2(w.find(".editor-stub").element)
    await nextTick()
    const dialog = w.findComponent({ name: "RenameDialog" })
    expect(dialog.props("target")).toEqual(CADRAGE)
    dialog.vm.$emit("rename", "Canada · Discovery")
    await nextTick()
    await nextTick()
    expect(rename).toHaveBeenCalledWith(CADRAGE, "Canada · Discovery")
    expect(dialog.props("target")).toBeNull()
  })

  it("keeps a renamed Feature and its Steps unfolded", async () => {
    const w = mountWithEditor()
    const lib = w.vm as unknown as { $: { setupState: Record<string, unknown> } }
    const state = lib.$.setupState as {
      setExpanded: (ids: string[]) => void
      expanded: Set<string>
    }
    state.setExpanded(["Canada · Cadrage", "Canada · Cadrage › Brief", "Other › Canada · Cadrage"])
    targetAtCaret.mockReturnValue(CADRAGE)
    f2(w.find(".editor-stub").element)
    await nextTick()
    w.findComponent({ name: "RenameDialog" }).vm.$emit("rename", "Discovery")
    await nextTick()
    await nextTick()
    expect([...state.expanded]).toEqual([
      "Discovery",
      "Discovery › Brief",
      "Other › Canada · Cadrage",
    ])
  })

  it("says where to put the caret when it is on nothing to rename", async () => {
    targetAtCaret.mockReturnValue(null)
    const w = mountWithEditor()
    f2(w.find(".editor-stub").element)
    await nextTick()
    expect(w.findComponent({ name: "RenameDialog" }).props("target")).toBeNull()
    expect(w.find(".toast").text()).toContain("Put the caret on a Feature, a Step, an Area")
  })

  it("offers the command in the palette", () => {
    const w = mountWithEditor()
    const commands = w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]
    expect(commands.find((c) => c.id === "rename")?.chord).toEqual({ key: "F2" })
  })
})

describe("App — on a phone", () => {
  let restore: typeof window.matchMedia
  beforeEach(() => {
    restore = window.matchMedia
    window.matchMedia = ((q: string) => ({
      matches: q.includes("max-width"),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia
  })
  afterEach(() => {
    window.matchMedia = restore
    history.replaceState(null, "", "/")
  })

  it("opens on the Macroplan alone, with no source pane", () => {
    const w = mountApp()
    expect(w.findComponent({ name: "MacroplanGrid" }).exists()).toBe(true)
    expect(w.findComponent({ name: "PlanEditor" }).exists()).toBe(false)
  })

  it("switches between the source and the Macroplan, with no Split on offer", async () => {
    const w = mountApp()
    const btn = (label: string) => w.findAll(".join button").find((b) => b.text() === label)!
    expect(btn("Split").classes()).toContain("max-md:hidden")
    expect(btn("Macroplan").attributes("aria-pressed")).toBe("true")
    await btn("Source").trigger("click")
    expect(w.findComponent({ name: "PlanEditor" }).exists()).toBe(true)
    expect(w.findComponent({ name: "MacroplanGrid" }).exists()).toBe(false)
  })

  it("draws the grid compact", () => {
    expect(mountApp().findComponent({ name: "MacroplanGrid" }).props("compact")).toBe(true)
  })

  it("leaves zoom to the palette, keeping the header for the plan switcher", () => {
    const w = mountApp()
    expect(w.find('[aria-label="Zoom in the Macroplan"]').exists()).toBe(false)
    const ids = (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]).map(
      (c) => c.id,
    )
    expect(ids).toContain("zoom-in")
  })
})

describe("App — fold all", () => {
  const nested =
    `[[feature]]\nname = "Payments"\nstart = 2026-06-01\n` +
    `[[step]]\nname = "Contract"\nfeature = "Payments"\nweeks = 1\n` +
    `[[feature]]\nname = "Search"\nstart = 2026-06-01\n` +
    `[[step]]\nname = "Index"\nfeature = "Search"\nweeks = 2\n`

  function mountNested(expanded: string[] = []) {
    localStorage.setItem(
      "macroplan:library",
      JSON.stringify({
        version: 1,
        activeId: "p",
        plans: [{ id: "p", name: "Nested", source: nested, expanded }],
      }),
    )
    return mount(App, { global: { stubs }, attachTo: document.body })
  }
  const toggle = (w: ReturnType<typeof mountNested>) => w.find('[aria-keyshortcuts="F"]')
  const grid = (w: ReturnType<typeof mountNested>) =>
    [...(w.findComponent({ name: "MacroplanGrid" }).props("expanded") as Set<string>)].sort()

  it("unfolds everything, then folds everything, from one button", async () => {
    const w = mountNested(["Payments"])
    expect(toggle(w).text()).toBe("Unfold all")
    await toggle(w).trigger("click")
    expect(grid(w)).toEqual(["Payments", "Search"])
    expect(toggle(w).text()).toBe("Fold all")
    await toggle(w).trigger("click")
    expect(grid(w)).toEqual([])
  })

  it("toggles on F", async () => {
    const w = mountNested()
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true }))
    await nextTick()
    expect(grid(w)).toEqual(["Payments", "Search"])
  })

  it("hides the button when no row has Steps", () => {
    expect(mountApp().find('[aria-keyshortcuts="F"]').exists()).toBe(false)
  })
})

describe("App — Area export", () => {
  const feat = (name: string, area?: string) =>
    `[[feature]]\nname = "${name}"\nstart = 2026-06-01\noriginal = 2026-06-15\n` +
    (area ? `area = ${JSON.stringify(area)}\n` : "")

  function mountSource(source: string) {
    localStorage.setItem(
      "macroplan:library",
      JSON.stringify({
        version: 1,
        activeId: "p",
        plans: [{ id: "p", name: "Areas", source, expanded: [] }],
      }),
    )
    return mount(App, { global: { stubs }, attachTo: document.body })
  }
  const areaLabels = (w: ReturnType<typeof mountSource>) =>
    (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[])
      .filter((c) => c.id.includes("area-png"))
      .map((c) => [c.id, c.group, c.label, c.chord ?? null])

  it("offers Copy and Download commands per Area", () => {
    const w = mountSource(feat("Deck", "Training") + feat("Loose") + feat("Email", "Comms"))
    expect(areaLabels(w)).toEqual([
      ["copy-area-png:Training", "Export", "Copy “Training” as PNG", null],
      ["download-area-png:Training", "Export", "Download “Training” as PNG", null],
      ["copy-area-png:Comms", "Export", "Copy “Comms” as PNG", null],
      ["download-area-png:Comms", "Export", "Download “Comms” as PNG", null],
    ])
  })

  it("offers no Area commands for a plan without Areas", () => {
    expect(areaLabels(mountSource(feat("A") + feat("B")))).toEqual([])
  })

  const run = (w: ReturnType<typeof mountSource>, id: string) =>
    (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[])
      .find((c) => c.id === id)!
      .run()

  it("draws the Area in a hidden host for the export, then clears it", async () => {
    const w = mountSource(feat("Deck", "Training") + feat("Email", "Comms"))
    let host: Element | null = null
    vi.mocked(toBlob).mockImplementationOnce(async () => {
      host = document.querySelector(".area-host")
      return new Blob(["png"])
    })
    await run(w, "download-area-png:Training")
    expect(host).not.toBeNull()
    expect(host!.getAttribute("aria-hidden")).toBe("true")
    await nextTick()
    expect(w.find(".area-host").exists()).toBe(false)
  })

  it("captures the Area's export root, not the offscreen host around it", async () => {
    const w = mountSource(feat("Deck", "Training"))
    await run(w, "download-area-png:Training")
    const node = vi.mocked(toBlob).mock.lastCall![0] as HTMLElement
    expect(node.classList.contains("export-root")).toBe(true)
    expect(node.classList.contains("area-host")).toBe(false)
  })

  it("clears the hidden host when the export fails", async () => {
    const w = mountSource(feat("Deck", "Training"))
    vi.mocked(toBlob).mockRejectedValueOnce(new Error("boom"))
    await run(w, "download-area-png:Training")
    await nextTick()
    expect(w.find(".area-host").exists()).toBe(false)
    expect(w.find(".alert-error").exists()).toBe(true)
  })

  it("never zooms the Area export, whatever the live zoom", async () => {
    localStorage.setItem("macroplan:zoom", "1.5")
    const w = mountSource(feat("Deck", "Training"))
    let zoomAttr: string | null | undefined
    vi.mocked(toBlob).mockImplementationOnce(async () => {
      zoomAttr = document.querySelector(".area-host macroplan-grid-stub")?.getAttribute("zoom")
      return new Blob(["png"])
    })
    await run(w, "download-area-png:Training")
    expect(zoomAttr).toBe("1")
  })

  const areaMenu = (w: ReturnType<typeof mountSource>) => w.find(".area-menu")
  const copyButton = (w: ReturnType<typeof mountSource>) =>
    w.find('button[title="Copy the rendered plan to the clipboard as a PNG"]')

  it("keeps Copy PNG and joins a menu of Areas right after it", () => {
    const w = mountSource(feat("Deck", "Training") + feat("Loose") + feat("Email", "Comms"))
    const join = copyButton(w).element.parentElement!
    expect(join.classList.contains("join")).toBe(true)
    expect(copyButton(w).element.nextElementSibling).toBe(areaMenu(w).element)
    expect(
      areaMenu(w)
        .findAll("li button")
        .map((b) => b.text()),
    ).toEqual(["Training", "Comms"])
  })

  it("has no Area menu for a plan without Areas", () => {
    const w = mountSource(feat("A"))
    expect(copyButton(w).exists()).toBe(true)
    expect(areaMenu(w).exists()).toBe(false)
  })

  // A clipboard that awaits the image, so the render runs to completion.
  function stubClipboard() {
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
  }
  afterEach(() => vi.unstubAllGlobals())

  const hostDuringCapture = () => {
    let host: Element | null | undefined
    vi.mocked(toBlob).mockImplementationOnce(async () => {
      host = document.querySelector(".area-host")
      return new Blob(["png"])
    })
    return () => host
  }

  it("copies the picked Area from the menu", async () => {
    const w = mountSource(feat("Deck", "Training") + feat("Email", "Comms"))
    stubClipboard()
    const host = hostDuringCapture()
    await areaMenu(w).findAll("li button")[1].trigger("click")
    await flushPromises()
    expect(host()).toBeTruthy()
    expect(w.find(".area-host").exists()).toBe(false)
  })

  it("still copies the whole plan from Copy PNG", async () => {
    const w = mountSource(feat("Deck", "Training") + feat("Email", "Comms"))
    stubClipboard()
    const host = hostDuringCapture()
    await copyButton(w).trigger("click")
    await flushPromises()
    expect(host()).toBeNull()
  })
})

describe("App — Area filter", () => {
  const feat = (name: string, area?: string, start = "2026-06-01") =>
    `[[feature]]\nname = "${name}"\nstart = ${start}\noriginal = 2026-06-15\n` +
    (area ? `area = ${JSON.stringify(area)}\n` : "")
  const MIXED = feat("Loose") + feat("Course", "Training") + feat("Pitch", "Comms", "2026-06-08")

  // An earlier download can leave the page on about:blank, where a relative
  // replaceState is ignored: set the address outright.
  const happyDOM = (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM
  function mountAt(url: string, source = MIXED) {
    happyDOM.setURL(new URL(url, "http://localhost:3000/").href)
    localStorage.setItem(
      "macroplan:library",
      JSON.stringify({
        version: 1,
        activeId: "p",
        plans: [{ id: "p", name: "Areas", source, expanded: [] }],
      }),
    )
    return mount(App, { global: { stubs }, attachTo: document.body })
  }
  afterEach(() => history.replaceState(null, "", "/"))

  type W = ReturnType<typeof mountAt>
  const liveGrid = (w: W) => w.findAllComponents({ name: "MacroplanGrid" })[0]
  const rows = (w: W) => (liveGrid(w).props("plan") as Plan).rows.map((r) => r.id)
  const title = (w: W) =>
    (w.findAllComponents({ name: "PlanHeader" })[0].props("plan") as Plan).title
  const filterMenu = (w: W) => w.find(".area-filter")
  const filterButton = (w: W) => filterMenu(w).find('[role="button"]')
  const checkbox = (w: W, label: string) =>
    filterMenu(w)
      .findAll("label")
      .find((l) => l.text() === label)!
      .find("input")
  const urlAreas = () => new URLSearchParams(location.search).getAll("area")
  const commandIds = (w: W) =>
    (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]).map((c) => c.id)

  it("draws only the Areas in ?area", () => {
    const w = mountAt("/?area=comms")
    expect(rows(w)).toEqual(["Pitch"])
    expect(title(w)).toMatch(/· Comms$/)
    expect((liveGrid(w).props("plan") as Plan).weeks[0]).toBe("2026-06-08")
  })

  it("shows the whole plan when no name matches", () => {
    const w = mountAt("/?area=nope")
    expect(rows(w)).toEqual(["Loose", "Course", "Pitch"])
    expect(filterButton(w).text()).toBe("Areas")
  })

  it("unchecking an Area in the menu hides it and writes the URL", async () => {
    const w = mountAt("/")
    expect(checkbox(w, "Training").element).toHaveProperty("checked", true)
    await checkbox(w, "Training").setValue(false)
    expect(rows(w)).toEqual(["Loose", "Pitch"])
    expect(urlAreas()).toEqual(["", "Comms"])
    expect(filterButton(w).text()).toBe("Areas · 2")
    expect(checkbox(w, "No Area").element).toHaveProperty("checked", true)
  })

  it("keeps the last shown Area checked", () => {
    const w = mountAt("/?area=Comms")
    expect(checkbox(w, "Comms").attributes("disabled")).toBeDefined()
    expect(checkbox(w, "Training").attributes("disabled")).toBeUndefined()
  })

  it("keeps the only Area of a plan checked", () => {
    const w = mountAt("/", feat("A", "Solo") + feat("B", "Solo"))
    expect(checkbox(w, "Solo").attributes("disabled")).toBeDefined()
  })

  it("Show all clears the filter", async () => {
    const w = mountAt("/?area=Comms")
    await filterMenu(w).find(".area-filter-all").trigger("click")
    expect(rows(w)).toEqual(["Loose", "Course", "Pitch"])
    expect(urlAreas()).toEqual([])
  })

  it("offers Show only per Area, No Area included", async () => {
    const w = mountAt("/")
    expect(commandIds(w).filter((id) => id.startsWith("show-"))).toEqual([
      "show-only:",
      "show-only:Training",
      "show-only:Comms",
    ])
    const cmds = w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]
    expect(cmds.find((c) => c.id === "show-only:")!.label).toBe("Show only “No Area”")
    await cmds.find((c) => c.id === "show-only:Training")!.run()
    await nextTick()
    expect(rows(w)).toEqual(["Course"])
    expect(commandIds(w)).toContain("show-all-areas")
  })

  it("has no filter for a plan without Areas", () => {
    const w = mountAt("/", feat("A") + feat("B"))
    expect(filterMenu(w).exists()).toBe(false)
    expect(commandIds(w).some((id) => id.startsWith("show-"))).toBe(false)
  })

  describe("exports", () => {
    const TITLED = 'title = "Rollout"\n' + MIXED
    function stubClipboard() {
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
    }
    afterEach(() => vi.unstubAllGlobals())

    // The title of what the renderer was handed, and whether the hidden host was up.
    function capture() {
      const seen = { title: "", host: false }
      vi.mocked(toBlob).mockImplementationOnce(async (node) => {
        seen.title = (node as HTMLElement).querySelector(".plan-title")?.textContent ?? ""
        seen.host = !!document.querySelector(".area-host")
        return new Blob(["png"])
      })
      return seen
    }
    const copyButton = (w: W) =>
      w.find('button[title="Copy the rendered plan to the clipboard as a PNG"]')
    const menuItems = (w: W) => w.find(".area-menu").findAll("li button")

    it("Copy PNG exports the whole plan while filtered", async () => {
      const w = mountAt("/?area=Comms", TITLED)
      stubClipboard()
      const seen = capture()
      await copyButton(w).trigger("click")
      await flushPromises()
      expect(seen).toEqual({ title: "Rollout", host: true })
      expect(w.find(".area-host").exists()).toBe(false)
    })

    it("Download PNG exports the whole plan while filtered", async () => {
      const w = mountAt("/?area=Comms", TITLED)
      const seen = capture()
      await (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[])
        .find((c) => c.id === "download-png")!
        .run()
      expect(seen.title).toBe("Rollout")
    })

    it("the Area menu keeps every Area while filtered", () => {
      const w = mountAt("/?area=Comms", TITLED)
      expect(menuItems(w).map((b) => b.text())).toEqual(["Current selection", "Training", "Comms"])
      expect(menuItems(mountAt("/", TITLED)).map((b) => b.text())).toEqual(["Training", "Comms"])
    })

    it("Current selection copies the filtered view", async () => {
      const w = mountAt("/?area=Comms", TITLED)
      stubClipboard()
      const seen = capture()
      await menuItems(w)[0].trigger("click")
      await flushPromises()
      expect(seen).toEqual({ title: "Rollout · Comms", host: true })
    })

    it("exports the selection from the Source-only view too", async () => {
      const w = mountAt("/?view=source&area=Comms", TITLED)
      const seen = capture()
      await (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[])
        .find((c) => c.id === "download-selection-png")!
        .run()
      expect(seen.title).toBe("Rollout · Comms")
    })

    it("copies a plan link that keeps the filter", async () => {
      const write = vi.fn(async (_: ClipboardItem[]) => {})
      stubClipboard()
      vi.stubGlobal("navigator", { ...navigator, clipboard: { write } })
      const w = mountAt("/?view=macroplan&area=Comms", TITLED)
      void (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[])
        .find((c) => c.id === "copy-link")!
        .run()
      const link = await (await write.mock.calls[0][0][0].getType("text/plain")).text()
      expect(link).toContain("?area=Comms#plan=1.")
      expect(link).not.toContain("view=")
    })

    it("opens a plan link on its filter", async () => {
      const w = mountAt("/?area=Comms" + (await planLink(TITLED, "")))
      await vi.waitFor(() => expect(location.hash).toBe(""))
      await flushPromises()
      expect(title(w)).toBe("Rollout · Comms")
      expect(urlAreas()).toEqual(["Comms"])
    })

    it("offers selection commands only while filtered", () => {
      const ids = ["copy-selection-png", "download-selection-png"]
      expect(commandIds(mountAt("/?area=Comms", TITLED))).toEqual(expect.arrayContaining(ids))
      expect(commandIds(mountAt("/", TITLED)).filter((id) => ids.includes(id))).toEqual([])
    })
  })

  it("leaves the hidden Areas' folds alone", async () => {
    const nested =
      `[[feature]]\nname = "Payments"\narea = "Money"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Contract"\nfeature = "Payments"\nweeks = 1\n` +
      `[[feature]]\nname = "Search"\narea = "Find"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Index"\nfeature = "Search"\nweeks = 2\n`
    happyDOM.setURL("http://localhost:3000/?area=Money")
    localStorage.setItem(
      "macroplan:library",
      JSON.stringify({
        version: 1,
        activeId: "p",
        plans: [{ id: "p", name: "Areas", source: nested, expanded: ["Search"] }],
      }),
    )
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    await w.find('[aria-keyshortcuts="F"]').trigger("click")
    expect([...(liveGrid(w).props("expanded") as Set<string>)].sort()).toEqual([
      "Payments",
      "Search",
    ])
    await w.find('[aria-keyshortcuts="F"]').trigger("click")
    expect([...(liveGrid(w).props("expanded") as Set<string>)]).toEqual(["Search"])
  })

  it("folds all over the shown rows only", async () => {
    const nested =
      `[[feature]]\nname = "Payments"\narea = "Money"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Contract"\nfeature = "Payments"\nweeks = 1\n` +
      `[[feature]]\nname = "Search"\narea = "Find"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Index"\nfeature = "Search"\nweeks = 2\n`
    const w = mountAt("/?area=Money", nested)
    await w.find('[aria-keyshortcuts="F"]').trigger("click")
    expect([...(liveGrid(w).props("expanded") as Set<string>)]).toEqual(["Payments"])
  })
})

describe("grid zoom", () => {
  const grid = (w: ReturnType<typeof mountApp>) => w.findComponent({ name: "MacroplanGrid" })
  const commands = (w: ReturnType<typeof mountApp>) =>
    w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]

  it("zooms the grid in from the header and remembers it", async () => {
    const w = mountApp()
    expect(grid(w).props("zoom")).toBe(1)
    await w.find('[aria-label="Zoom in the Macroplan"]').trigger("click")
    expect(grid(w).props("zoom")).toBe(1.15)
    expect(localStorage.getItem("macroplan:zoom")).toBe("1.15")
  })

  it("shows the level and resets it on click", async () => {
    const w = mountApp()
    await w.find('[aria-label="Zoom in the Macroplan"]').trigger("click")
    const reset = w.find('[aria-label="Reset the Macroplan zoom"]')
    expect(reset.text()).toBe("115%")
    await reset.trigger("click")
    expect(grid(w).props("zoom")).toBe(1)
  })

  it("disables zooming in at the largest level", () => {
    localStorage.setItem("macroplan:zoom", "1.5")
    const w = mountApp()
    expect(w.find('[aria-label="Zoom in the Macroplan"]').attributes("disabled")).toBeDefined()
  })

  it("offers zoom commands in the palette", async () => {
    const w = mountApp()
    const zoom = commands(w)
      .filter((c) => c.id.startsWith("zoom-"))
      .map((c) => [c.id, c.group, c.label, c.chord ?? null])
    expect(zoom).toEqual([
      ["zoom-in", "View", "Zoom in the Macroplan", { key: "+" }],
      ["zoom-out", "View", "Zoom out the Macroplan", { key: "-" }],
      ["zoom-reset", "View", "Reset the Macroplan zoom", { key: "0" }],
    ])
    commands(w)
      .find((c) => c.id === "zoom-in")!
      .run()
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1.15)
  })

  it("opens the format reference from the palette, holding shortcuts while open", async () => {
    const w = mountApp()
    const ids = commands(w).map((c) => c.id)
    expect(ids[ids.indexOf("tutorial") + 1]).toBe("reference")
    const reference = commands(w).find((c) => c.id === "reference")!
    expect(reference.group).toBe("Plan")
    reference.run()
    await nextTick()
    expect(w.findComponent({ name: "FormatReference" }).props("open")).toBe(true)
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "+", bubbles: true }))
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1)
  })

  it("opens the format reference on Mod+/ even while typing, and on R outside a field", async () => {
    const w = mountApp()
    const open = () => w.findComponent({ name: "FormatReference" }).props("open")
    const field = document.body.appendChild(document.createElement("textarea"))
    const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true }
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }))
    await nextTick()
    expect(open()).toBe(false)
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "/", ...mod, bubbles: true }))
    await nextTick()
    expect(open()).toBe(true)
    field.remove()
    w.findComponent({ name: "FormatReference" }).vm.$emit("close")
    await nextTick()
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true }))
    await nextTick()
    expect(open()).toBe(true)
  })

  it("zooms on +/=, - and 0 outside the editor", async () => {
    const w = mountApp()
    const press = (key: string, target: EventTarget = document.body) =>
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
    press("+")
    press("=")
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1.3)
    press("-")
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1.15)
    press("0")
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1)
    const field = document.body.appendChild(document.createElement("textarea"))
    press("+", field)
    await nextTick()
    expect(grid(w).props("zoom")).toBe(1)
    field.remove()
  })
})

describe("App — the shared Library", () => {
  type Status = "connecting" | "live" | "offline" | "signed-out" | "gone"

  function stubLibrary(opts: { status?: Status; mine?: boolean; people?: Person[] } = {}) {
    const source = ref(SAMPLE_PLAN)
    const derived = useDerivedPlan(source)
    const status = ref<Status>(opts.status ?? "live")
    const plans = [{ id: "a", name: "Alpha" }]
    const shared: SharedState = {
      status,
      setLocale: async () => {},
      pending: computed(() => false),
      me: ref({
        email: "ada@sezane.com",
        name: "Ada",
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      }),
      notice: ref<string | null>(null),
      clientId: "cid",
      domains: ["sezane.com"],
      canArchive: () => opts.mine ?? true,
      archiveList: computed(() => []),
      restore: vi.fn(async () => {}),
      signIn: vi.fn(async () => {}),
      signOut: vi.fn(async () => {}),
      undo: vi.fn(),
      redo: vi.fn(),
      attachEditor: vi.fn(),
      presence: {
        people: computed(() => opts.people ?? []),
        byRow: computed(() => new Map()),
        clash: computed(() => null),
        carets: computed(() => []),
      },
    }
    const library: Library = {
      source: computed({ get: () => source.value, set: (v) => (source.value = v) }),
      plan: derived.plan,
      error: derived.error,
      errorLines: derived.errorLines,
      hints: derived.hints,
      versionHint: derived.versionHint,
      expanded: computed(() => new Set<string>()),
      toggleExpanded: vi.fn(),
      setExpanded: vi.fn(),
      plans: computed(() => plans),
      activeId: computed(() => "a"),
      selectPlan: vi.fn(),
      newPlan: vi.fn(),
      startTutorial: vi.fn(),
      archivePlan: vi.fn(async () => null),
      archived: computed(() => null),
      restorePlan: vi.fn(),
      shared,
    }
    return library
  }

  function mountShared(library: Library) {
    return mount(App, { global: { stubs, provide: { [LIBRARY_KEY as symbol]: library } } })
  }

  it("a shared Library ignores a plan link", async () => {
    history.replaceState(null, "", "/" + (await planLink('title = "Linked"\n', "")))
    const w = mountShared(stubLibrary())
    // Longer than a private Library takes to read and clear a link.
    await new Promise((r) => setTimeout(r, 100))
    expect(location.hash).toMatch(/^#plan=/)
    const ids = (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]).map(
      (c) => c.id,
    )
    expect(ids).not.toContain("copy-link")
    history.replaceState(null, "", "/")
  })

  it("a new plan from the palette or the switcher opens the starter", async () => {
    const library = stubLibrary()
    const w = mountShared(library)
    const cmds = w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]
    cmds.find((c) => c.id === "new")!.run()
    w.findComponent({ name: "PlanSwitcher" }).vm.$emit("new")
    await nextTick()
    expect(library.newPlan).toHaveBeenCalledTimes(2)
    for (const [source] of vi.mocked(library.newPlan).mock.calls) {
      expect(source).toContain("[[feature]]")
      expect(source).toMatch(/Ctrl\+Space|⌥\+Space/)
    }
  })

  it("opens Preferences from the Colleague's face and saves the language to their account", async () => {
    const library = stubLibrary()
    const setLocale = vi.fn(async (l: "en" | "fr" | null) => chooseLocale(l))
    library.shared!.setLocale = setLocale
    const w = mountShared(library)
    await w.find("header .me").trigger("click")
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(location.hash).toBe("#preferences")
    expect(w.findComponent({ name: "MacroplanGrid" }).exists()).toBe(false)
    expect(w.find("#prefs-title").text()).toBe("Preferences")
    expect(w.text()).toContain("ada@sezane.com")
    const radios = w.findAll("input[name='locale']")
    expect(radios).toHaveLength(3) // browser, English, Français
    await radios[2].trigger("change")
    await flushPromises()
    expect(setLocale).toHaveBeenCalledWith("fr")
    expect(w.find("#prefs-title").text()).toBe("Préférences")
    expect(w.text()).toContain("Enregistré")
    await w.find(".prefs .back").trigger("click")
    // history.back() is async in a browser; happy-dom fires popstate on its own time.
    window.dispatchEvent(new PopStateEvent("popstate"))
    history.replaceState(null, "", location.pathname + location.search)
    window.dispatchEvent(new PopStateEvent("popstate"))
    await flushPromises()
    expect(w.find("#prefs-title").exists()).toBe(false)
    chooseLocale(null)
  })

  it("keeps the language choice when the server refuses it, and says so", async () => {
    const library = stubLibrary()
    library.shared!.setLocale = vi.fn(async () => {
      throw new Error("nope")
    })
    const w = mountShared(library)
    await w.find("header .me").trigger("click")
    await vi.dynamicImportSettled()
    await flushPromises()
    await w.findAll("input[name='locale']")[2].trigger("change")
    await flushPromises()
    expect(w.text()).toContain("Couldn’t save your language")
    history.replaceState(null, "", location.pathname + location.search)
    window.dispatchEvent(new PopStateEvent("popstate"))
  })

  it("shows who is in the plan in the navbar, whichever panes are open", async () => {
    const bob: Person = {
      clientId: 2,
      name: "Bob Ray",
      email: "bob@sezane.com",
      color: "#1d4ed8",
      picture: null,
      block: "Payments",
    }
    const w = mountShared(stubLibrary({ people: [bob] }))
    const title = () => w.find("header .avatar").attributes("title")
    expect(title()).toBe("Bob Ray · editing Payments")
    await w.find("button[aria-keyshortcuts='1']").trigger("click")
    expect(w.findComponent({ name: "MacroplanGrid" }).exists()).toBe(false)
    expect(title()).toBe("Bob Ray · editing Payments")
    await w.find("button[aria-keyshortcuts='3']").trigger("click")
    expect(title()).toBe("Bob Ray · editing Payments")
    // The view rides in the URL: put back the default for the tests after this one.
    await w.find("button[aria-keyshortcuts='2']").trigger("click")
    const calm = mountShared(stubLibrary())
    expect(calm.find(".avatar").exists()).toBe(false)
  })

  it("makes the editor readonly while offline", async () => {
    const library = stubLibrary({ status: "live" })
    const w = mountShared(library)
    const editorProps = () => w.findComponent({ name: "PlanEditor" }).props()
    expect(editorProps().readonly).toBe(false)
    expect(editorProps().history).toBe("custom")
    library.shared!.status.value = "offline"
    await nextTick()
    expect(editorProps().readonly).toBe(true)
  })

  it("keeps the editor readonly before the plan was ever live", () => {
    const w = mountShared(stubLibrary({ status: "connecting" }))
    expect(w.findComponent({ name: "PlanEditor" }).props().readonly).toBe(true)
  })

  it("hides Archive when the Colleague is not the Creator", () => {
    const w = mountShared(stubLibrary({ mine: false }))
    const ids = (w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]).map(
      (c) => c.id,
    )
    expect(ids).not.toContain("archive")
    expect(w.find(".dropdown-content button.archive").exists()).toBe(false)
  })

  it("shows the Creator message as a toast when archive is refused", async () => {
    const library = stubLibrary()
    vi.mocked(library.archivePlan).mockRejectedValueOnce(
      new Error("Only its Creator can archive this Macroplan."),
    )
    const w = mountShared(library)
    const archive = (
      w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]
    ).find((c) => c.id === "archive")!
    archive.run()
    await flushPromises()
    expect(w.find(".alert-error").text()).toBe("Only its Creator can archive this Macroplan.")
    expect(w.find(".undo").exists()).toBe(false)
  })

  it("loads the shared chrome and shows its notice as a toast", async () => {
    const library = stubLibrary()
    const w = mountShared(library)
    library.shared!.notice.value = "That Macroplan was archived or never existed."
    // The chrome is an async component: the notice waits for its chunk.
    await vi.waitFor(() =>
      expect(w.find(".alert-error").text()).toBe("That Macroplan was archived or never existed."),
    )
  })

  it("loads no shared chrome in a private Library", async () => {
    const w = mountApp()
    await flushPromises()
    expect(w.findComponent({ name: "SharedChrome" }).exists()).toBe(false)
  })

  it("routes undo and redo to the shared history", async () => {
    const library = stubLibrary()
    const w = mountShared(library)
    w.findComponent({ name: "PlanEditor" }).vm.$emit("undo")
    w.findComponent({ name: "PlanEditor" }).vm.$emit("redo")
    expect(library.shared!.undo).toHaveBeenCalled()
    expect(library.shared!.redo).toHaveBeenCalled()
  })

  it("passes the shared Archive label to the switcher", () => {
    const w = mountShared(stubLibrary())
    expect(w.findComponent({ name: "PlanSwitcher" }).props("shared")).toBe(true)
    expect(mountApp().findComponent({ name: "PlanSwitcher" }).props("shared")).toBe(false)
  })

  it("keeps presence out of exported PNGs", () => {
    const bob: Person = {
      clientId: 2,
      name: "Bob Ray",
      email: "bob@sezane.com",
      color: "#1d4ed8",
      picture: null,
      block: "Payments",
    }
    const w = mountShared(stubLibrary({ people: [bob] }))
    const root = w.find(".export-root")
    expect(root.find(".avatar").exists()).toBe(false)
    expect(root.findComponent({ name: "MacroplanGrid" }).props("presence")).toBeDefined()
    const rule = /\.export-root\.exporting :deep\(\.presence-chip\)\s*\{\s*display: none;/
    expect(appSource).toMatch(rule)
  })
})

describe("App — language", () => {
  afterEach(() => chooseLocale(null))

  const commands = (w: ReturnType<typeof mountApp>) =>
    w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]

  it("offers French in French, keeps it in this browser, and offers the way back", async () => {
    const w = mountApp()
    const fr = commands(w).find((c) => c.id === "language-fr")!
    expect(fr.label).toBe("Passer en français")
    fr.run()
    await nextTick()
    expect(locale.value).toBe("fr")
    expect(localStorage.getItem("macroplan:locale")).toBe("fr")
    expect(w.text()).toContain("Commandes")
    expect(commands(w).map((c) => c.id)).toContain("language-browser")
    commands(w)
      .find((c) => c.id === "language-en")!
      .run()
    await nextTick()
    expect(w.text()).toContain("Commands")
  })

  it("has no Preferences without an account", () => {
    const w = mountApp()
    expect(commands(w).some((c) => c.id === "preferences")).toBe(false)
    expect(w.find("header .me").exists()).toBe(false)
  })
})

describe("App — plan links", () => {
  const commands = (w: ReturnType<typeof mountApp>) =>
    w.findComponent({ name: "CommandPalette" }).props("commands") as Command[]
  const run = (w: ReturnType<typeof mountApp>, id: string) =>
    commands(w)
      .find((c) => c.id === id)!
      .run()

  afterEach(() => history.replaceState(null, "", "/"))

  it("opens a plan link into the Library and clears it from the address", async () => {
    history.replaceState(null, "", "/?view=macroplan" + (await planLink('title = "Linked"\n', "")))
    const w = mountApp()
    // Decompressing a stream takes a few turns of the event loop.
    await vi.waitFor(() => expect(location.hash).toBe(""))
    await flushPromises()
    expect(w.text()).toContain("Linked")
    expect(location.search).toBe("?view=macroplan")
  })

  it("a broken link leaves the Library alone", async () => {
    history.replaceState(null, "", "/#plan=1.AAAA")
    const w = mountApp()
    await vi.waitFor(() => expect(location.hash).toBe(""))
    await flushPromises()
    expect(JSON.parse(localStorage.getItem("macroplan:library")!).plans).toHaveLength(1)
    expect(w.text()).toContain("This link holds no Macroplan. It may be cut off.")
  })

  it("copies a link that opens the same source, starting the write in the gesture's tick", async () => {
    // Safari refuses a clipboard write started after an await: the link goes in
    // as a pending ClipboardItem, like the PNG.
    const write = vi.fn(async (_: ClipboardItem[]) => {})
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
    const w = mountApp()
    void run(w, "copy-link")
    expect(write).toHaveBeenCalledTimes(1)
    const blob = await write.mock.calls[0][0][0].getType("text/plain")
    const link = await blob.text()
    // happy-dom's origin is "null", so take the fragment from the string.
    expect(link.startsWith(location.origin + location.pathname + "#plan=1.")).toBe(true)
    expect(await planFromHash(link.slice(link.indexOf("#")))).toBe(SAMPLE_PLAN)
    await flushPromises()
    expect(w.text()).toContain("Link copied to clipboard")
    vi.unstubAllGlobals()
  })

  it("opens a link pasted into a tab already open", async () => {
    const w = mountApp()
    history.replaceState(null, "", "/" + (await planLink('title = "Pasted"\n', "")))
    window.dispatchEvent(new HashChangeEvent("hashchange"))
    await vi.waitFor(() => expect(location.hash).toBe(""))
    await flushPromises()
    expect(w.text()).toContain("Pasted")
  })

  it("lists Copy link in the Export group", () => {
    const cmd = commands(mountApp()).find((c) => c.id === "copy-link")!
    expect([cmd.group, cmd.label]).toEqual(["Export", "Copy a link to the Macroplan"])
  })
})
