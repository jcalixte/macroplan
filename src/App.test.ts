// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { mount, enableAutoUnmount, flushPromises } from "@vue/test-utils"
import { computed, nextTick, ref } from "vue"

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
import { downloadSource } from "./composables/useSourceExport"
import { SAMPLE_PLAN } from "./data/sample"
import { useDerivedPlan } from "./library/derive"
import { LIBRARY_KEY, type Library, type SharedState } from "./library/types"
import type { Person } from "./library/presenceView"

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
    expect(w.find(".undo").text()).toContain("“Q3 — Checkout revamp” left the Archive for good.")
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

  it("switches panes with Alt+1/2/3 by physical key", async () => {
    const w = mount(App, { global: { stubs }, attachTo: document.body })
    press({ key: "¡", code: "Digit1", altKey: true })
    await nextTick()
    expect(w.find('[aria-keyshortcuts="Alt+1"]').attributes("aria-pressed")).toBe("true")
    press({ key: "3", code: "Digit3", altKey: true })
    await nextTick()
    expect(w.find('[aria-keyshortcuts="Alt+3"]').attributes("aria-pressed")).toBe("true")
    press({ key: "2", code: "Digit2", altKey: true }) // back to the default for later tests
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
    `[[feature]]\nname = "Payments"\n` +
    `[[step]]\nname = "Contract"\nfeature = "Payments"\nstart = 2026-06-01\nweeks = 1\n` +
    `[[feature]]\nname = "Search"\n` +
    `[[step]]\nname = "Index"\nfeature = "Search"\nstart = 2026-06-01\nweeks = 2\n`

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

  function stubLibrary(
    opts: {
      status?: Status
      mine?: boolean
      expiresAt?: string
      signedIn?: boolean
      people?: Person[]
      clash?: Person
      pending?: boolean
    } = {},
  ) {
    const source = ref(SAMPLE_PLAN)
    const derived = useDerivedPlan(source)
    const status = ref<Status>(opts.status ?? "live")
    const pending = ref(opts.pending ?? false)
    const plans = [{ id: "a", name: "Alpha" }]
    const shared: SharedState = {
      status,
      pending: computed(() => pending.value),
      me: ref(
        opts.signedIn === false
          ? null
          : {
              email: "ada@sezane.com",
              name: "Ada",
              expiresAt: opts.expiresAt ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
            },
      ),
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
        clash: computed(() => opts.clash ?? null),
      },
    }
    const library: Library = {
      source: computed({ get: () => source.value, set: (v) => (source.value = v) }),
      plan: derived.plan,
      error: derived.error,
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

  it("shows header avatars and warns when another Colleague is in my block", async () => {
    const bob: Person = {
      clientId: 2,
      name: "Bob Ray",
      email: "bob@sezane.com",
      color: "#1d4ed8",
      block: "Payments",
    }
    const w = mountShared(stubLibrary({ people: [bob], clash: bob }))
    expect(w.find(".avatar").attributes("title")).toBe("Bob Ray")
    expect(w.text()).toContain("Bob Ray is also editing Payments")
    const calm = mountShared(stubLibrary())
    expect(calm.find(".avatar").exists()).toBe(false)
    expect(calm.text()).not.toContain("is also editing")
  })

  const google = {
    accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), disableAutoSelect: vi.fn() } },
  }
  beforeEach(() => {
    ;(window as unknown as { google: unknown }).google = google
  })
  afterEach(() => {
    delete (window as unknown as { google?: unknown }).google
  })

  it("shows the sign-in panel when signed out", async () => {
    const w = mountShared(stubLibrary({ status: "signed-out", signedIn: false }))
    // The panel is an async component: wait for its chunk, then for Google.
    await vi.waitFor(() => expect(w.find(".sign-in-panel").exists()).toBe(true))
    await vi.waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled())
    expect(google.accounts.id.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({ client_id: "cid", hd: "sezane.com" }),
    )
  })

  it("shows Offline — read-only and makes the editor readonly", async () => {
    const library = stubLibrary({ status: "live" })
    const w = mountShared(library)
    const editorProps = () => w.findComponent({ name: "PlanEditor" }).props()
    expect(w.text()).not.toContain("Offline — read-only")
    expect(editorProps().readonly).toBe(false)
    expect(editorProps().history).toBe("custom")
    library.shared!.status.value = "offline"
    await nextTick()
    expect(w.text()).toContain("Offline — read-only")
    expect(editorProps().readonly).toBe(true)
  })

  it("shows no Offline banner before the plan was ever live, but stays readonly", () => {
    const w = mountShared(stubLibrary({ status: "connecting" }))
    expect(w.text()).not.toContain("Offline — read-only")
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

  it("shows the notice as a toast", async () => {
    const library = stubLibrary()
    const w = mountShared(library)
    library.shared!.notice.value = "That Macroplan was archived or never existed."
    await nextTick()
    expect(w.find(".alert-error").text()).toBe("That Macroplan was archived or never existed.")
  })

  it("warns an hour before the session ends", async () => {
    const soon = mountShared(
      stubLibrary({ expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() }),
    )
    expect(soon.text()).toContain("Your session ends soon — sign in again")
    const later = mountShared(
      stubLibrary({ expiresAt: new Date(Date.now() + 2 * 3_600_000).toISOString() }),
    )
    expect(later.text()).not.toContain("Your session ends soon — sign in again")
  })

  it("routes undo and redo to the shared history", async () => {
    const library = stubLibrary()
    const w = mountShared(library)
    w.findComponent({ name: "PlanEditor" }).vm.$emit("undo")
    w.findComponent({ name: "PlanEditor" }).vm.$emit("redo")
    expect(library.shared!.undo).toHaveBeenCalled()
    expect(library.shared!.redo).toHaveBeenCalled()
  })

  it("warns to keep the tab open while offline with unsynced edits", async () => {
    const library = stubLibrary({ status: "live", pending: true })
    const w = mountShared(library)
    expect(w.text()).not.toContain("Unsynced edits")
    library.shared!.status.value = "offline"
    await nextTick()
    expect(w.text()).toContain("Unsynced edits — keep this tab open until you're back online")
    expect(w.text()).not.toContain("Offline — read-only")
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
      block: "Payments",
    }
    const w = mountShared(stubLibrary({ people: [bob] }))
    const root = w.find(".export-root")
    expect(root.find(".avatars").exists()).toBe(true)
    expect(root.findComponent({ name: "MacroplanGrid" }).props("presence")).toBeDefined()
    const rule =
      /\.export-root\.exporting :deep\(\.avatars\),\s*\.export-root\.exporting :deep\(\.presence-chip\)\s*\{\s*display: none;/
    expect(appSource).toMatch(rule)
  })
})
