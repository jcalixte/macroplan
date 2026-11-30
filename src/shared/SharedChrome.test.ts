// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { mount, enableAutoUnmount } from "@vue/test-utils"
import { computed, nextTick, ref } from "vue"
import SharedChrome from "./SharedChrome.vue"
import type { SharedState } from "../library/types"
import type { Person } from "../library/presenceView"

type Status = "connecting" | "live" | "offline" | "signed-out" | "gone" | "outdated"

function stubShared(
  opts: {
    status?: Status
    expiresAt?: string
    signedIn?: boolean
    clash?: Person
    pending?: boolean
  } = {},
): SharedState {
  const pending = ref(opts.pending ?? false)
  return {
    status: ref<Status>(opts.status ?? "live"),
    setLocale: async () => {},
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
    canArchive: () => true,
    archiveList: computed(() => []),
    restore: vi.fn(async () => {}),
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    undo: vi.fn(),
    redo: vi.fn(),
    attachEditor: vi.fn(),
    presence: {
      people: computed(() => (opts.clash ? [opts.clash] : [])),
      byRow: computed(() => new Map()),
      clash: computed(() => opts.clash ?? null),
      carets: computed(() => []),
    },
  }
}

function mountChrome(shared: SharedState, synced = true) {
  return mount(SharedChrome, { props: { shared, synced, activeId: "a" } })
}

enableAutoUnmount(afterEach)

const google = {
  accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), disableAutoSelect: vi.fn() } },
}
beforeEach(() => {
  ;(window as unknown as { google: unknown }).google = google
})
afterEach(() => {
  delete (window as unknown as { google?: unknown }).google
})

describe("SharedChrome", () => {
  it("warns when another Colleague is in my block", () => {
    const bob: Person = {
      clientId: 2,
      name: "Bob Ray",
      email: "bob@sezane.com",
      color: "#1d4ed8",
      picture: null,
      block: "Payments",
    }
    expect(mountChrome(stubShared({ clash: bob })).text()).toContain(
      "Bob Ray is also editing Payments",
    )
    expect(mountChrome(stubShared()).text()).not.toContain("is also editing")
    // A tutorial lesson is not synced, so no one can clash in it.
    expect(mountChrome(stubShared({ clash: bob }), false).text()).not.toContain("is also editing")
  })

  it("asks to reload when the tab is outdated", async () => {
    const reload = vi.fn()
    vi.stubGlobal("location", { ...location, reload })
    const w = mountChrome(stubShared({ status: "outdated" }))
    expect(w.text()).toContain("A new version of Macroplan is out — reload to keep editing.")
    await w.get("button").trigger("click")
    expect(reload).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it("shows the sign-in panel when signed out", async () => {
    const w = mountChrome(stubShared({ status: "signed-out", signedIn: false }))
    // The panel waits for Google to render its button.
    await vi.waitFor(() => expect(w.find(".sign-in-panel").exists()).toBe(true))
    await vi.waitFor(() => expect(google.accounts.id.renderButton).toHaveBeenCalled())
    expect(google.accounts.id.initialize).toHaveBeenLastCalledWith(
      expect.objectContaining({ client_id: "cid", hd: "sezane.com" }),
    )
  })

  it("shows Offline — read-only when a plan already live at mount drops", async () => {
    const shared = stubShared({ status: "live" })
    const w = mountChrome(shared)
    expect(w.text()).not.toContain("Offline — read-only")
    shared.status.value = "offline"
    await nextTick()
    expect(w.text()).toContain("Offline — read-only")
  })

  it("shows no Offline banner before the plan was ever live", () => {
    const w = mountChrome(stubShared({ status: "connecting" }))
    expect(w.text()).not.toContain("Offline — read-only")
  })

  it("emits the notice as an error toast and clears it", async () => {
    const shared = stubShared()
    const w = mountChrome(shared)
    shared.notice.value = "That Macroplan was archived or never existed."
    await nextTick()
    expect(w.emitted("toast")).toEqual([["err", "That Macroplan was archived or never existed."]])
    expect(shared.notice.value).toBeNull()
  })

  it("warns an hour before the session ends", () => {
    const soon = mountChrome(
      stubShared({ expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() }),
    )
    expect(soon.text()).toContain("Your session ends soon — sign in again")
    const later = mountChrome(
      stubShared({ expiresAt: new Date(Date.now() + 2 * 3_600_000).toISOString() }),
    )
    expect(later.text()).not.toContain("Your session ends soon — sign in again")
  })

  it("warns to keep the tab open while offline with unsynced edits", async () => {
    const shared = stubShared({ status: "live", pending: true })
    const w = mountChrome(shared)
    expect(w.text()).not.toContain("Unsynced edits")
    shared.status.value = "offline"
    await nextTick()
    expect(w.text()).toContain("Unsynced edits — keep this tab open until you're back online")
    expect(w.text()).not.toContain("Offline — read-only")
  })
})
