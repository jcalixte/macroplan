// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from "vitest"
import { ref } from "vue"
import type { Awareness } from "y-protocols/awareness"
import { SAMPLE_PLAN } from "../data/sample"
import type { PlanStatus } from "./provider"
import { createSharedLibrary } from "./sharedLibrary"

const MODE = { kind: "shared" as const, clientId: "cid", domains: ["sezane.com"] }
const ME = { email: "ada@sezane.com", name: "Ada", expiresAt: "2026-12-07T00:00:00.000Z" }

interface Summary {
  id: string
  title: string
  creatorEmail: string
  mine: boolean
}

/** An in-memory stand-in for the server's /api routes. */
function fakeServer(
  init: { plans?: Summary[]; signedIn?: boolean; onArchive?: (id: string) => void } = {},
) {
  const plans: Summary[] = [...(init.plans ?? [])]
  const archive: (Summary & { archivedAt: string })[] = []
  let signedIn = init.signedIn ?? true
  const calls: { method: string; path: string; body?: unknown }[] = []
  let nextId = 1

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json" },
    })

  const fetch = vi.fn(async (input: RequestInfo | URL, initReq?: RequestInit) => {
    const path = String(input)
    const method = initReq?.method ?? "GET"
    const body = initReq?.body ? JSON.parse(String(initReq.body)) : undefined
    calls.push({ method, path, body })
    if (path === "/api/auth/google" && method === "POST") {
      signedIn = true
      return json(ME)
    }
    if (path === "/api/auth/signout") {
      signedIn = false
      return new Response(null, { status: 204 })
    }
    if (!signedIn) return json({ error: "Sign in first" }, 401)
    if (path === "/api/me") return json(ME)
    if (path === "/api/plans" && method === "GET") return json(plans)
    if (path === "/api/plans" && method === "POST") {
      const p = { id: `new${nextId++}`, title: "Untitled", creatorEmail: ME.email, mine: true }
      plans.push(p)
      return json(p, 201)
    }
    if (path === "/api/archive") return json(archive)
    const m = path.match(/^\/api\/plans\/([^/]+)\/(archive|restore)$/)
    if (m && method === "POST") {
      const [, id, action] = m
      if (action === "archive") {
        const i = plans.findIndex((p) => p.id === id)
        if (i === -1) return json({ error: "not found" }, 404)
        if (!plans[i].mine) return json({ error: "Only its Creator can do that" }, 403)
        const [p] = plans.splice(i, 1)
        archive.unshift({ ...p, archivedAt: new Date().toISOString() })
        // Like the server, close the plan's sockets (4404) before answering.
        init.onArchive?.(id)
      } else {
        const i = archive.findIndex((p) => p.id === id)
        if (i === -1) return json({ error: "not found" }, 404)
        const [{ archivedAt: _, ...p }] = archive.splice(i, 1)
        plans.push(p)
      }
      return new Response(null, { status: 204 })
    }
    return json({ error: "not found" }, 404)
  })

  return {
    fetch: fetch as unknown as typeof globalThis.fetch,
    calls,
    plans,
    archive,
    setSignedIn: (value: boolean) => {
      signedIn = value
    },
  }
}

/** A connectPlan stand-in: records each connection and lets the test drive its status. */
function fakeConnect() {
  const connections: {
    id: string
    status: ReturnType<typeof ref<PlanStatus>>
    pending: ReturnType<typeof ref<boolean>>
    destroy: ReturnType<typeof vi.fn>
    awareness: Awareness
  }[] = []
  const connect = vi.fn((id: string, _doc: unknown, awareness: Awareness) => {
    const c = {
      id,
      status: ref<PlanStatus>("connecting"),
      pending: ref(false),
      destroy: vi.fn(),
      awareness,
    }
    connections.push(c)
    return { status: c.status, pending: c.pending, destroy: c.destroy }
  })
  return { connect: connect as never, connections }
}

function fakeLocation(pathname = "/", search = "") {
  const location = { pathname, search } as Location
  const history = {
    state: null,
    replaceState: vi.fn((_state: unknown, _title: string, url: string) => {
      const u = new URL(url, "http://localhost")
      location.pathname = u.pathname
      location.search = u.search
    }),
  } as unknown as History
  return { location, history }
}

const plan = (id: string, title: string, mine = true): Summary => ({
  id,
  title,
  creatorEmail: mine ? ME.email : "bob@sezane.com",
  mine,
})

function setup(
  opts: {
    plans?: Summary[]
    signedIn?: boolean
    path?: string
    search?: string
    onArchive?: (id: string, net: ReturnType<typeof fakeConnect>) => void
  } = {},
) {
  const net = fakeConnect()
  const server = fakeServer({ ...opts, onArchive: (id) => opts.onArchive?.(id, net) })
  const nav = fakeLocation(opts.path, opts.search)
  const confirm = vi.fn(() => true)
  const deps = { fetch: server.fetch, connect: net.connect, storage: localStorage, confirm, ...nav }
  return { server, net, nav, deps, confirm, open: () => createSharedLibrary(MODE, deps) }
}

beforeEach(() => localStorage.clear())

describe("createSharedLibrary", () => {
  it("is signed-out when /api/me answers 401", async () => {
    const { open, net } = setup({ signedIn: false })
    const lib = await open()
    expect(lib.shared?.status.value).toBe("signed-out")
    expect(lib.shared?.me.value).toBeNull()
    expect(lib.plans.value).toEqual([])
    expect(net.connections).toHaveLength(0)
  })

  it("seeds the sample when the shared Library is empty", async () => {
    const { open, server, net } = setup()
    const lib = await open()
    expect(server.calls).toContainEqual({
      method: "POST",
      path: "/api/plans",
      body: { source: SAMPLE_PLAN },
    })
    expect(lib.plans.value.map((p) => p.id)).toEqual(["new1"])
    expect(lib.activeId.value).toBe("new1")
    expect(net.connections.map((c) => c.id)).toEqual(["new1"])
  })

  it("opens the plan named in the path", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha"), plan("b", "Bravo")], path: "/b" })
    const lib = await open()
    expect(lib.activeId.value).toBe("b")
    expect(net.connections.map((c) => c.id)).toEqual(["b"])
    expect(lib.shared?.notice.value).toBeNull()
  })

  it("falls back with a toast for an archived id", async () => {
    localStorage.setItem("macroplan:shared:last", "b")
    const { open } = setup({ plans: [plan("a", "Alpha"), plan("b", "Bravo")], path: "/gone" })
    const lib = await open()
    expect(lib.activeId.value).toBe("b")
    expect(lib.shared?.notice.value).toBe("That Macroplan was archived or never existed.")
  })

  it("writes /<id> on switch and keeps ?view", async () => {
    const { open, nav, net } = setup({
      plans: [plan("a", "Alpha"), plan("b", "Bravo")],
      path: "/a",
      search: "?view=source",
    })
    const lib = await open()
    lib.selectPlan("b")
    expect(nav.history.replaceState).toHaveBeenLastCalledWith(null, "", "/b?view=source")
    expect(localStorage.getItem("macroplan:shared:last")).toBe("b")
    expect(net.connections.map((c) => c.id)).toEqual(["a", "b"])
    expect(net.connections[0].destroy).toHaveBeenCalled()
  })

  it("keeps tutorial lessons in the tab", async () => {
    const { open, server, nav } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    const before = server.calls.length
    const urlWrites = vi.mocked(nav.history.replaceState).mock.calls.length
    lib.startTutorial("2026-06-01")
    const lessons = lib.plans.value.filter((p) => p.group === "Tutorial")
    expect(lessons.length).toBeGreaterThan(1)
    expect(lessons.every((p) => p.id.startsWith("tutorial:"))).toBe(true)
    expect(lib.activeId.value).toBe(lessons[0].id)
    expect(lib.source.value).toContain("[[feature]]")
    lib.source.value = 'title = "Mine"\n'
    expect(lib.source.value).toBe('title = "Mine"\n')
    expect(server.calls.length).toBe(before)
    expect(vi.mocked(nav.history.replaceState).mock.calls.length).toBe(urlWrites)

    const reloaded = await setup({ plans: [plan("a", "Alpha")], path: "/a" }).open()
    expect(reloaded.plans.value.some((p) => p.group === "Tutorial")).toBe(false)
  })

  it("rejects archive by a non-Creator with the Creator message", async () => {
    const { open } = setup({ plans: [plan("a", "Alpha"), plan("b", "Bravo", false)], path: "/b" })
    const lib = await open()
    expect(lib.shared?.canArchive("a")).toBe(true)
    expect(lib.shared?.canArchive("b")).toBe(false)
    await expect(lib.archivePlan("b")).rejects.toThrow(
      "Only its Creator can archive this Macroplan.",
    )
    expect(lib.activeId.value).toBe("b")
  })

  it("leaves the Colleague on the open plan when archive is refused", async () => {
    const { open, net } = setup({
      plans: [plan("a", "Alpha"), plan("b", "Bravo", false)],
      path: "/b",
    })
    const lib = await open()
    net.connections[0].status.value = "live"
    await expect(lib.archivePlan("b")).rejects.toThrow()
    expect(lib.activeId.value).toBe("b")
    expect(net.connections).toHaveLength(1)
    expect(net.connections[0].destroy).not.toHaveBeenCalled()
    expect(lib.shared?.status.value).toBe("live")
    expect(lib.shared?.notice.value).toBeNull()
  })

  it("ignores the 4404 its own archive closes the open plan with", async () => {
    const { open, net } = setup({
      plans: [plan("a", "Alpha"), plan("b", "Bravo")],
      path: "/b",
      onArchive: (id, n) => {
        const c = n.connections.find((x) => x.id === id && !x.destroy.mock.calls.length)
        if (c) c.status.value = "gone"
      },
    })
    const lib = await open()
    await expect(lib.archivePlan("b")).resolves.toBeNull()
    await new Promise((r) => setTimeout(r, 0))
    expect(lib.activeId.value).toBe("a")
    expect(lib.shared?.notice.value).toBeNull()
    expect(net.connections.map((c) => c.id)).toEqual(["b", "a"])
  })

  it("archives the open plan, opens another and restores it from the Archive", async () => {
    const { open } = setup({ plans: [plan("a", "Alpha"), plan("b", "Bravo")], path: "/b" })
    const lib = await open()
    await expect(lib.archivePlan("b")).resolves.toBeNull()
    expect(lib.plans.value.map((p) => p.id)).toEqual(["a"])
    expect(lib.activeId.value).toBe("a")
    expect(lib.archived.value).toEqual({ id: "b", name: "Bravo" })
    expect(lib.shared?.archiveList.value).toEqual([{ id: "b", name: "Bravo" }])
    await lib.shared?.restore("b")
    expect(lib.plans.value.map((p) => p.id)).toEqual(["a", "b"])
    expect(lib.activeId.value).toBe("b")
    expect(lib.archived.value).toBeNull()
  })

  it("keeps fold state per plan in storage", async () => {
    const { open } = setup({ plans: [plan("a", "Alpha"), plan("b", "Bravo")], path: "/a" })
    const lib = await open()
    lib.toggleExpanded("Payments")
    expect(JSON.parse(localStorage.getItem("macroplan:shared:expanded:a")!)).toEqual(["Payments"])
    lib.selectPlan("b")
    expect([...lib.expanded.value]).toEqual([])
    lib.setExpanded(["Search"])
    lib.selectPlan("a")
    expect([...lib.expanded.value]).toEqual(["Payments"])
    expect(JSON.parse(localStorage.getItem("macroplan:shared:expanded:b")!)).toEqual(["Search"])
  })

  it("resolves offline with a notice when the server cannot be reached", async () => {
    const { deps } = setup()
    const failing = vi.fn(async () => {
      throw new TypeError("Failed to fetch")
    }) as unknown as typeof fetch
    const lib = await createSharedLibrary(MODE, { ...deps, fetch: failing })
    expect(lib.shared?.status.value).toBe("offline")
    expect(lib.shared?.notice.value).not.toBeNull()
  })

  it("opens another plan with the notice when the open one is archived", async () => {
    const { open, net, server } = setup({
      plans: [plan("a", "Alpha"), plan("b", "Bravo", false)],
      path: "/b",
    })
    const lib = await open()
    server.plans.splice(1, 1) // the Creator archived it elsewhere
    net.connections[0].status.value = "gone"
    await vi.waitFor(() => expect(lib.activeId.value).toBe("a"))
    expect(lib.plans.value.map((p) => p.id)).toEqual(["a"])
    expect(lib.shared?.notice.value).toBe("That Macroplan was archived or never existed.")
  })

  it("mirrors the open plan's connection status", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    expect(lib.shared?.status.value).toBe("connecting")
    net.connections[0].status.value = "live"
    await vi.waitFor(() => expect(lib.shared?.status.value).toBe("live"))
  })

  it("signs out and back in", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    await lib.shared?.signOut()
    expect(lib.shared?.status.value).toBe("signed-out")
    expect(net.connections[0].destroy).toHaveBeenCalled()
    await lib.shared?.signIn("token")
    expect(lib.shared?.me.value).toEqual(ME)
    expect(lib.activeId.value).toBe("a")
    expect(net.connections).toHaveLength(2)
  })

  it("publishes the Colleague and, throttled, the block under the caret", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] })
    try {
      const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
      const lib = await open()
      const awareness = net.connections[0].awareness
      expect(awareness.getLocalState()).toMatchObject({
        user: { name: "Ada", email: "ada@sezane.com" },
        block: null,
      })

      const textarea = document.createElement("textarea")
      document.body.append(textarea)
      textarea.focus()
      lib.shared?.attachEditor(() => textarea)
      const src = '[[feature]]\nname = "Payments"\n\n[[feature]]\nname = "Search"\n'
      textarea.value = src
      const at = (line: number) => {
        textarea.selectionStart = textarea.selectionEnd =
          src.split("\n").slice(0, line).join("\n").length + 1
        document.dispatchEvent(new Event("selectionchange"))
      }
      at(1)
      expect((awareness.getLocalState() as { block: string }).block).toBe("Payments")
      at(4)
      expect((awareness.getLocalState() as { block: string }).block).toBe("Payments")
      vi.advanceTimersByTime(250)
      expect((awareness.getLocalState() as { block: string }).block).toBe("Search")
      textarea.remove()
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps the open plan when signing in again", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    net.connections[0].status.value = "live"
    lib.source.value = 'title = "Unsent"\n'
    await lib.shared?.signIn("token")
    expect(lib.activeId.value).toBe("a")
    expect(net.connections).toHaveLength(1)
    expect(net.connections[0].destroy).not.toHaveBeenCalled()
    expect(lib.source.value).toBe('title = "Unsent"\n')
    expect(lib.shared?.me.value).toEqual(ME)
    expect(lib.shared?.status.value).toBe("live")
  })

  it("asks before switching with unsynced edits", async () => {
    const { open, net, confirm } = setup({
      plans: [plan("a", "Alpha"), plan("b", "Bravo")],
      path: "/a",
    })
    const lib = await open()
    net.connections[0].pending.value = true
    expect(lib.shared?.pending.value).toBe(true)
    confirm.mockReturnValueOnce(false)
    lib.selectPlan("b")
    expect(confirm).toHaveBeenCalledWith(
      "Your latest edits haven't reached the server yet. Switch anyway?",
    )
    expect(lib.activeId.value).toBe("a")
    expect(net.connections[0].destroy).not.toHaveBeenCalled()
    lib.selectPlan("b")
    expect(lib.activeId.value).toBe("b")
    expect(lib.shared?.pending.value).toBe(false)
    lib.selectPlan("a")
    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it("prompts before unload while edits are unsynced", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    await open()
    const calm = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(calm)
    expect(calm.defaultPrevented).toBe(false)
    net.connections[0].pending.value = true
    const risky = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(risky)
    expect(risky.defaultPrevented).toBe(true)
  })

  it("reconnects on 4401 when the session is still valid", async () => {
    const { open, net } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    net.connections[0].status.value = "signed-out"
    await vi.waitFor(() => expect(net.connections).toHaveLength(2))
    expect(net.connections[1].id).toBe("a")
    expect(net.connections[0].destroy).toHaveBeenCalled()
    expect(lib.shared?.me.value).toEqual(ME)
    expect(lib.shared?.status.value).toBe("connecting")
  })

  it("asks to sign in on 4401 when the session is gone, then keeps the plan", async () => {
    const { open, net, server } = setup({ plans: [plan("a", "Alpha")], path: "/a" })
    const lib = await open()
    lib.source.value = 'title = "Unsent"\n'
    server.setSignedIn(false)
    net.connections[0].status.value = "signed-out"
    await vi.waitFor(() => expect(lib.shared?.status.value).toBe("signed-out"))
    expect(lib.shared?.me.value).toBeNull()
    expect(net.connections).toHaveLength(1)
    await lib.shared?.signIn("token")
    expect(net.connections).toHaveLength(2)
    expect(net.connections[1].id).toBe("a")
    expect(lib.source.value).toBe('title = "Unsent"\n')
  })
})
