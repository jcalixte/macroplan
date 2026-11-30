// @vitest-environment node
import { createServer } from "node:http"
import type { Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import * as decoding from "lib0/decoding"
import * as encoding from "lib0/encoding"
import { WebSocket, WebSocketServer } from "ws"
import { Awareness } from "y-protocols/awareness"
import * as syncProtocol from "y-protocols/sync"
import * as Y from "yjs"
import { createSession, SESSION_COOKIE } from "../../server/auth.ts"
import type { Colleague } from "../../server/auth.ts"
import { openDatabase } from "../../server/db.ts"
import type { Database } from "../../server/db.ts"
import { createPlan } from "../../server/plans.ts"
import { attachSync } from "../../server/sync.ts"
import { backoffMs, connectPlan } from "./provider"

const ADA: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada", picture: null }
const cleanups: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function until(check: () => boolean, timeout = 3000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Timed out waiting")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)),
  )
}

async function startSync(db: Database, opts: Parameters<typeof attachSync>[2] = {}) {
  const server = createServer()
  const sync = attachSync(server, db, opts)
  const port = await listen(server)
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        sync.close()
        server.close(() => resolve())
      }),
  )
  return port
}

function withHeaders(cookie?: string): typeof globalThis.WebSocket {
  return class extends WebSocket {
    constructor(url: string) {
      const headers: Record<string, string> = { origin: `http://${new URL(url).host}` }
      if (cookie) headers.cookie = cookie
      super(url, { headers })
    }
  } as unknown as typeof globalThis.WebSocket
}

function client(port: number, id: string, cookie?: string, extra = {}) {
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  const provider = connectPlan(id, doc, awareness, {
    url: (planId) => `ws://127.0.0.1:${port}/ws/${planId}`,
    WebSocketImpl: withHeaders(cookie),
    ...extra,
  })
  cleanups.push(() => {
    provider.destroy()
    awareness.destroy()
  })
  return { doc, awareness, provider, text: () => doc.getText("source").toString() }
}

function seeded(): { db: Database; id: string; cookie: string } {
  const db = openDatabase(":memory:")
  const plan = createPlan(db, ADA, 'title = "Q3"\n')
  return { db, id: plan.id, cookie: `${SESSION_COOKIE}=${createSession(db, ADA).id}` }
}

describe("connectPlan", () => {
  it("goes live and receives the plan's text", async () => {
    const { db, id, cookie } = seeded()
    const port = await startSync(db)
    const ada = client(port, id, cookie)
    expect(ada.provider.status.value).toBe("connecting")
    await until(() => ada.provider.status.value === "live")
    expect(ada.text()).toBe('title = "Q3"\n')
  })

  it("sends local edits that another client receives", async () => {
    const { db, id, cookie } = seeded()
    const port = await startSync(db)
    const ada = client(port, id, cookie)
    const grace = client(port, id, cookie)
    await until(
      () => ada.provider.status.value === "live" && grace.provider.status.value === "live",
    )
    ada.doc.getText("source").insert(0, "# hi\n")
    await until(() => grace.text().startsWith("# hi\n"))
    ada.awareness.setLocalState({ name: "Ada" })
    await until(() => grace.awareness.getStates().get(ada.doc.clientID)?.name === "Ada")
  })

  it("goes offline when pongs stop and reconnects with backoff", async () => {
    let connections = 0
    const server = createServer()
    const wss = new WebSocketServer({ server })
    wss.on("connection", (conn) => {
      connections += 1
      const doc = new Y.Doc()
      conn.on("message", (data: Buffer) => {
        const decoder = decoding.createDecoder(new Uint8Array(data))
        if (decoding.readVarUint(decoder) !== 0) return
        const encoder = encoding.createEncoder()
        encoding.writeVarUint(encoder, 0)
        syncProtocol.readSyncMessage(decoder, encoder, doc, null)
        if (encoding.length(encoder) > 1) conn.send(encoding.toUint8Array(encoder))
      })
    })
    const port = await listen(server)
    cleanups.push(
      () =>
        new Promise<void>((resolve) => {
          for (const conn of wss.clients) conn.terminate()
          wss.close(() => server.close(() => resolve()))
        }),
    )
    const waits: number[] = []
    const ada = client(port, "any", undefined, {
      pingMs: 50,
      backoff: (attempt: number) => {
        waits.push(attempt)
        return 20
      },
    })
    await until(() => ada.provider.status.value === "live")
    await until(() => ada.provider.status.value === "offline")
    await until(() => connections >= 2)
    expect(waits[0]).toBe(0)
  })

  it("backs off further while the server stays unreachable", async () => {
    const closed = createServer()
    const port = await listen(closed)
    await new Promise((resolve) => closed.close(resolve))
    const waits: number[] = []
    const ada = client(port, "any", undefined, {
      backoff: (attempt: number) => {
        waits.push(attempt)
        return 10
      },
    })
    await until(() => waits.length >= 3)
    expect(waits.slice(0, 3)).toEqual([0, 1, 2])
    expect(ada.provider.status.value).not.toBe("live")
  })

  it("stops on 4401 as signed-out and on 4404 as gone", async () => {
    const { db, id, cookie } = seeded()
    const port = await startSync(db)
    const out = client(port, id, undefined, { backoff: () => 10 })
    await until(() => out.provider.status.value === "signed-out")
    const gone = client(port, "no-such-plan", cookie, { backoff: () => 10 })
    await until(() => gone.provider.status.value === "gone")
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(out.provider.status.value).toBe("signed-out")
    expect(gone.provider.status.value).toBe("gone")
  })

  it("sends its build and stops reconnecting on 4426", async () => {
    const { db, id, cookie } = seeded()
    const port = await startSync(db, { build: "new" })
    const stale = client(port, id, cookie, { build: "old", backoff: () => 10 })
    await until(() => stale.provider.status.value === "outdated")
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(stale.provider.status.value).toBe("outdated")
    const fresh = client(port, id, cookie, { build: "new" })
    await until(() => fresh.provider.status.value === "live")
  })

  it("caps backoff at 30 s", () => {
    expect([0, 1, 2, 3].map(backoffMs)).toEqual([1000, 2000, 4000, 8000])
    expect(backoffMs(5)).toBe(30000)
    expect(backoffMs(40)).toBe(30000)
  })

  it("is pending until a pong follows a local edit", async () => {
    const { db, id, cookie } = seeded()
    const port = await startSync(db)
    const ada = client(port, id, cookie, { pingMs: 50 })
    await until(() => ada.provider.status.value === "live")
    expect(ada.provider.pending.value).toBe(false)
    ada.doc.getText("source").insert(0, "# acked\n")
    expect(ada.provider.pending.value).toBe(true)
    await until(() => !ada.provider.pending.value)
    const row = db.prepare("SELECT COUNT(*) AS n FROM updates WHERE plan_id = ?").get(id) as {
      n: number
    }
    expect(Number(row.n)).toBeGreaterThan(0)
  })

  it("sends offline edits after reconnect", async () => {
    const { db, id, cookie } = seeded()
    const server = createServer()
    let sync = attachSync(server, db)
    const port = await listen(server)
    cleanups.push(
      () =>
        new Promise<void>((resolve) => {
          sync.close()
          server.close(() => resolve())
        }),
    )
    const ada = client(port, id, cookie, { pingMs: 50, backoff: () => 50 })
    await until(() => ada.provider.status.value === "live")

    sync.close()
    await until(() => ada.provider.status.value !== "live")
    ada.doc.getText("source").insert(0, "# written offline\n")
    expect(ada.provider.pending.value).toBe(true)
    sync = attachSync(server, db)

    await until(() => ada.provider.status.value === "live")
    await until(() => !ada.provider.pending.value)
    const grace = client(port, id, cookie)
    await until(() => grace.provider.status.value === "live")
    expect(grace.text()).toBe('# written offline\ntitle = "Q3"\n')
  })
})
