import { createServer } from "node:http"
import type { Server } from "node:http"
import type { AddressInfo } from "node:net"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as decoding from "lib0/decoding"
import * as encoding from "lib0/encoding"
import { WebSocket } from "ws"
import * as awarenessProtocol from "y-protocols/awareness"
import * as syncProtocol from "y-protocols/sync"
import * as Y from "yjs"
import { createSession, SESSION_COOKIE } from "./auth.ts"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"
import type { Database } from "./db.ts"
import { archivePlan, createPlan, loadDoc } from "./plans.ts"
import { attachSync } from "./sync.ts"

const ADA: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada", picture: null }
const GRACE: Colleague = { sub: "s2", email: "grace@sezane.com", name: "Grace", picture: null }
const DAY = 24 * 60 * 60 * 1000
const SERVER = "server"

const cleanups: (() => void | Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function until(check: () => boolean, timeout = 2000): Promise<void> {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error("Timed out waiting")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

async function startSync(db: Database, opts: Parameters<typeof attachSync>[2] = {}) {
  const server: Server = createServer()
  const sync = attachSync(server, db, opts)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        sync.close()
        server.close(() => resolve())
      }),
  )
  return { port: (server.address() as AddressInfo).port, sync }
}

interface Client {
  ws: WebSocket
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  text: () => string
  synced: () => boolean
  closed: Promise<number>
  pongs: number
}

function connect(
  port: number,
  path: string,
  cookie?: string,
  origin: string | null = `http://127.0.0.1:${port}`,
  doc = new Y.Doc(),
): Client {
  const headers: Record<string, string> = {}
  if (cookie) headers.cookie = cookie
  if (origin !== null) headers.origin = origin
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers })
  const awareness = new awarenessProtocol.Awareness(doc)
  awareness.setLocalState(null)
  let synced = false
  const client: Client = {
    ws,
    doc,
    awareness,
    text: () => doc.getText("source").toString(),
    synced: () => synced,
    closed: new Promise((resolve) => ws.on("close", (code) => resolve(code))),
    pongs: 0,
  }
  const send = (encoder: encoding.Encoder) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(encoding.toUint8Array(encoder))
  }
  ws.on("open", () => {
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, 0)
    syncProtocol.writeSyncStep1(encoder, doc)
    send(encoder)
  })
  ws.on("message", (data: Buffer) => {
    const decoder = decoding.createDecoder(new Uint8Array(data))
    const type = decoding.readVarUint(decoder)
    if (type === 0) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, 0)
      const kind = syncProtocol.readSyncMessage(decoder, encoder, doc, SERVER)
      if (kind === syncProtocol.messageYjsSyncStep2) synced = true
      if (encoding.length(encoder) > 1) send(encoder)
    } else if (type === 1) {
      awarenessProtocol.applyAwarenessUpdate(awareness, decoding.readVarUint8Array(decoder), SERVER)
    } else if (type === 9) {
      client.pongs += 1
    }
  })
  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (origin === SERVER) return
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, 0)
    syncProtocol.writeUpdate(encoder, update)
    send(encoder)
  })
  awareness.on("update", ({ added, updated, removed }: AwarenessChange, origin: unknown) => {
    if (origin === SERVER) return
    const encoder = encoding.createEncoder()
    encoding.writeVarUint(encoder, 1)
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]),
    )
    send(encoder)
  })
  cleanups.push(() => {
    awareness.destroy()
    ws.terminate()
  })
  return client
}

interface AwarenessChange {
  added: number[]
  updated: number[]
  removed: number[]
}

function refusal(client: Client): Promise<number | undefined> {
  return new Promise((resolve) => {
    client.ws.on("error", () => {})
    client.ws.on("unexpected-response", (request, response) => {
      resolve(response.statusCode)
      request.destroy()
    })
    client.ws.on("open", () => resolve(undefined))
  })
}

function cookieFor(db: Database, colleague = ADA, now?: Date): string {
  return `theme=dark; ${SESSION_COOKIE}=${createSession(db, colleague, now).id}`
}

function updateCount(db: Database, id: string): number {
  const row = db.prepare("SELECT COUNT(*) AS n FROM updates WHERE plan_id = ?").get(id) as {
    n: number
  }
  return Number(row.n)
}

describe("sync loop", () => {
  it("closes 4401 without a session", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    expect(await connect(port, `/ws/${plan.id}`).closed).toBe(4401)
    expect(await connect(port, `/ws/${plan.id}`, `${SESSION_COOKIE}=nope`).closed).toBe(4401)
  })

  it("closes 4404 for an unknown or archived plan", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    archivePlan(db, plan.id, ADA.sub)
    const { port } = await startSync(db)
    expect(await connect(port, "/ws/no-such-plan", cookieFor(db)).closed).toBe(4404)
    expect(await connect(port, `/ws/${plan.id}`, cookieFor(db)).closed).toBe(4404)
  })

  it("closes 4426 when the tab's build differs from the server's", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: "new" })
    const stale = connect(port, `/ws/${plan.id}?v=old`, cookieFor(db))
    expect(await stale.closed).toBe(4426)
    expect(stale.synced()).toBe(false)
    expect(await connect(port, `/ws/${plan.id}`, cookieFor(db)).closed).toBe(4426)
  })

  it("flushes a stale tab's pending edit before asking it to reload", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: "new" })
    const grace = connect(port, `/ws/${plan.id}?v=new`, cookieFor(db, GRACE))
    await until(grace.synced)

    const offline = loadDoc(db, plan.id) as Y.Doc
    offline.getText("source").insert(0, "# typed before the deploy\n")
    const stale = connect(port, `/ws/${plan.id}?v=old`, cookieFor(db), undefined, offline)
    expect(await stale.closed).toBe(4426)
    await until(() => grace.text() === '# typed before the deploy\ntitle = "Q3"\n')
    expect(updateCount(db, plan.id)).toBeGreaterThan(0)
  })

  it("sends a stale tab no plan text", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: "new" })
    const grace = connect(port, `/ws/${plan.id}?v=new`, cookieFor(db, GRACE))
    await until(grace.synced)
    grace.awareness.setLocalState({ name: "Grace" })
    grace.doc.getText("source").insert(0, "# secret\n")
    await until(() => updateCount(db, plan.id) > 0)

    const stale = connect(port, `/ws/${plan.id}?v=old`, cookieFor(db))
    const received: Uint8Array[] = []
    stale.ws.on("message", (data: Buffer) => received.push(new Uint8Array(data)))
    stale.ws.on("open", () => stale.awareness.setLocalState({ name: "Ada" }))
    expect(await stale.closed).toBe(4426)
    expect(received).toHaveLength(1)
    const decoder = decoding.createDecoder(received[0])
    expect(decoding.readVarUint(decoder)).toBe(0)
    expect(decoding.readVarUint(decoder)).toBe(syncProtocol.messageYjsSyncStep1)
    expect(stale.text()).toBe("")
    expect([...stale.awareness.getStates().keys()]).toEqual([stale.awareness.clientID])
    grace.ws.send(new Uint8Array([9]))
    await until(() => grace.pongs === 1)
    expect([...grace.awareness.getStates().values()]).toEqual([{ name: "Grace" }])
  })

  it("closes a silent stale tab after the grace", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: "new", staleGraceMs: 100 })
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/${plan.id}?v=old`, {
      headers: { cookie: cookieFor(db), origin: `http://127.0.0.1:${port}` },
    })
    cleanups.push(() => ws.terminate())
    const start = Date.now()
    expect(await new Promise((resolve) => ws.on("close", resolve))).toBe(4426)
    expect(Date.now() - start).toBeLessThan(1000)
  })

  it("accepts any build when the server has no version", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: null })
    const tab = connect(port, `/ws/${plan.id}?v=old`, cookieFor(db))
    await until(() => tab.synced())
    expect(tab.text()).toBe('title = "Q3"\n')
  })

  it("accepts a tab with the server's build", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { build: "new" })
    const tab = connect(port, `/ws/${plan.id}?v=new`, cookieFor(db))
    await until(() => tab.synced())
  })

  it("refuses upgrades outside /ws/<id>", async () => {
    const db = openDatabase(":memory:")
    const { port } = await startSync(db)
    const client = connect(port, "/elsewhere", cookieFor(db))
    const failed = new Promise<boolean>((resolve) => client.ws.on("error", () => resolve(true)))
    expect(await failed).toBe(true)
  })

  it("refuses an upgrade from another origin", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const client = connect(port, `/ws/${plan.id}`, cookieFor(db), "https://evil.apoena.dev")
    expect(await refusal(client)).toBe(403)
  })

  it("refuses an upgrade without an origin", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const client = connect(port, `/ws/${plan.id}`, cookieFor(db), null)
    expect(await refusal(client)).toBe(403)
  })

  it("closes a plan's sockets with 4404 when it is archived", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const other = createPlan(db, GRACE, 'title = "Q4"\n')
    const { port, sync } = await startSync(db)
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    const grace = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    const bystander = connect(port, `/ws/${other.id}`, cookieFor(db, GRACE))
    await until(() => ada.synced() && grace.synced() && bystander.synced())
    ada.doc.getText("source").insert(0, "# last words\n")
    await until(() => grace.text().startsWith("# last words\n"))

    archivePlan(db, plan.id, ADA.sub)
    sync.closePlan(plan.id)
    expect(await ada.closed).toBe(4404)
    expect(await grace.closed).toBe(4404)
    const row = db.prepare("SELECT toml FROM plans WHERE id = ?").get(plan.id) as { toml: string }
    expect(row.toml).toBe('# last words\ntitle = "Q3"\n')
    expect(updateCount(db, plan.id)).toBe(0)
    expect(await connect(port, `/ws/${plan.id}`, cookieFor(db)).closed).toBe(4404)

    bystander.ws.send(new Uint8Array([9]))
    await until(() => bystander.pongs === 1)
  })

  it("syncs an existing plan's text to a new client", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const client = connect(port, `/ws/${plan.id}`, cookieFor(db))
    await until(client.synced)
    expect(client.text()).toBe('title = "Q3"\n')
  })

  it("relays an edit from one client to another", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    const grace = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    await until(() => ada.synced() && grace.synced())
    ada.doc.getText("source").insert(0, "# shared\n")
    await until(() => grace.text() === '# shared\ntitle = "Q3"\n')
  })

  it("an update survives a restart", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "macroplan-sync-")), "macroplan.db")
    const db = openDatabase(file)
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    const grace = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    await until(() => ada.synced() && grace.synced())
    ada.doc.getText("source").insert(0, "# shared\n")
    await until(() => grace.text().startsWith("# shared\n"))

    const reopened = openDatabase(file)
    cleanups.push(() => reopened.close())
    expect(updateCount(reopened, plan.id)).toBeGreaterThan(0)
    expect(loadDoc(reopened, plan.id)?.getText("source").toString()).toBe(
      '# shared\ntitle = "Q3"\n',
    )
  })

  it("compacts when the last client leaves", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    await until(ada.synced)
    ada.doc.getText("source").delete(0, ada.text().length)
    ada.doc.getText("source").insert(0, 'title = "Q4"\n')
    await until(() => updateCount(db, plan.id) > 0)
    ada.ws.close()
    const toml = () =>
      (db.prepare("SELECT toml, title FROM plans WHERE id = ?").get(plan.id) as {
        toml: string
        title: string
      }) ?? { toml: "", title: "" }
    await until(() => updateCount(db, plan.id) === 0)
    expect(toml()).toEqual({ toml: 'title = "Q4"\n', title: "Q4" })
  })

  it("answers a ping with a pong", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const client = connect(port, `/ws/${plan.id}`, cookieFor(db))
    await until(client.synced)
    client.ws.send(new Uint8Array([9]))
    await until(() => client.pongs === 1)
  })

  it("relays awareness and clears it when a client leaves", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    const grace = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    await until(() => ada.synced() && grace.synced())
    ada.awareness.setLocalState({ name: "Ada" })
    const adaId = ada.awareness.clientID
    await until(() => grace.awareness.getStates().get(adaId)?.name === "Ada")
    ada.ws.close()
    await until(() => !grace.awareness.getStates().has(adaId))
  })

  it("closes a socket when its session expires", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const cookie = cookieFor(db, ADA, new Date(Date.now() - 7 * DAY + 150))
    const client = connect(port, `/ws/${plan.id}`, cookie)
    await until(client.synced)
    const start = Date.now()
    expect(await client.closed).toBe(4401)
    expect(Date.now() - start).toBeLessThan(1000)
  })

  it("closes a socket that sends a frame over 2 MiB", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db)
    const client = connect(port, `/ws/${plan.id}`, cookieFor(db))
    await until(client.synced)
    client.ws.on("error", () => {})
    client.ws.send(new Uint8Array(2 * 1024 * 1024 + 1))
    expect(await client.closed).toBe(1009)
  })

  it("survives a failing compaction on leave", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const errors: unknown[] = []
    const logged = vi.spyOn(console, "error").mockImplementation((...args) => errors.push(args))
    cleanups.push(() => logged.mockRestore())
    const { port } = await startSync(db, {
      compact: () => {
        throw new Error("disk full")
      },
    })
    const ada = connect(port, `/ws/${plan.id}`, cookieFor(db))
    await until(ada.synced)
    ada.awareness.setLocalState({ name: "Ada" })
    ada.doc.getText("source").insert(0, "# kept\n")
    await until(() => updateCount(db, plan.id) > 0)
    ada.ws.close()
    await until(() => errors.length > 0)

    const grace = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    await until(grace.synced)
    expect(grace.text()).toBe('# kept\ntitle = "Q3"\n')
    expect(grace.awareness.getStates().size).toBe(0)
  })

  it("closes a socket that stays silent", async () => {
    const db = openDatabase(":memory:")
    const plan = createPlan(db, ADA, 'title = "Q3"\n')
    const { port } = await startSync(db, { idleMs: 200 })
    const chatty = connect(port, `/ws/${plan.id}`, cookieFor(db))
    const silent = connect(port, `/ws/${plan.id}`, cookieFor(db, GRACE))
    await until(() => chatty.synced() && silent.synced())
    const pinger = setInterval(() => chatty.ws.send(new Uint8Array([9])), 50)
    cleanups.push(() => clearInterval(pinger))
    const start = Date.now()
    expect(await silent.closed).toBe(4408)
    expect(Date.now() - start).toBeLessThan(1000)
    expect(chatty.ws.readyState).toBe(WebSocket.OPEN)
  })
})
