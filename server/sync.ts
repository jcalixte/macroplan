import type { IncomingMessage, Server } from "node:http"
import type { Duplex } from "node:stream"
import * as decoding from "lib0/decoding"
import * as encoding from "lib0/encoding"
import { WebSocket, WebSocketServer } from "ws"
import * as awarenessProtocol from "y-protocols/awareness"
import * as syncProtocol from "y-protocols/sync"
import * as Y from "yjs"
import { readSession, SESSION_COOKIE } from "./auth.ts"
import type { Database } from "./db.ts"
import { MAX_BODY_BYTES, sameOrigin } from "./origin.ts"
import { appendUpdate, COMPACT_AT, compact, loadDoc } from "./plans.ts"

const MESSAGE_SYNC = 0
const MESSAGE_AWARENESS = 1
const MESSAGE_PING = 9
const PATH = /^\/ws\/([^/?#]+)$/
export const IDLE_MS = 30_000
export const STALE_GRACE_MS = 5_000

interface Room {
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  conns: Map<WebSocket, Set<number>>
  /** Tabs on a different build: their edits are applied, nothing is sent back. */
  stale: Set<WebSocket>
}

interface AwarenessChange {
  added: number[]
  updated: number[]
  removed: number[]
}

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=")
    if (at === -1 || part.slice(0, at).trim() !== name) continue
    const value = part.slice(at + 1).trim()
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return undefined
}

function planId(pathname: string): string | null {
  const match = PATH.exec(pathname)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

function send(conn: WebSocket, message: Uint8Array): void {
  if (conn.readyState === WebSocket.OPEN) conn.send(message)
}

function message(type: number, write: (encoder: encoding.Encoder) => void): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, type)
  write(encoder)
  return encoding.toUint8Array(encoder)
}

export function attachSync(
  server: Server,
  db: Database,
  opts: {
    now?: () => Date
    compact?: typeof compact
    idleMs?: number
    /** The build being served; a tab announcing a different one is flushed, then told to reload. */
    build?: string | null
    /** How long a tab on a different build may take to send its pending edits. */
    staleGraceMs?: number
  } = {},
): { close(): void; closePlan(id: string): void } {
  const now = opts.now ?? (() => new Date())
  const compactPlan = opts.compact ?? compact
  const idleMs = opts.idleMs ?? IDLE_MS
  const build = opts.build ?? null
  const staleGraceMs = opts.staleGraceMs ?? STALE_GRACE_MS
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY_BYTES })
  const rooms = new Map<string, Room>()
  const timers = new Map<WebSocket, NodeJS.Timeout>()
  const idle = new Map<WebSocket, NodeJS.Timeout>()
  const grace = new Map<WebSocket, NodeJS.Timeout>()

  function tryCompact(id: string, doc: Y.Doc): void {
    try {
      compactPlan(db, id, doc)
    } catch (error) {
      console.error(`compaction of ${id} failed; its update log is kept`, error)
    }
  }

  function forget(conn: WebSocket): void {
    clearTimeout(timers.get(conn))
    timers.delete(conn)
    clearTimeout(idle.get(conn))
    idle.delete(conn)
    clearTimeout(grace.get(conn))
    grace.delete(conn)
  }

  function keepAlive(conn: WebSocket): void {
    clearTimeout(idle.get(conn))
    idle.set(
      conn,
      setTimeout(() => conn.close(4408, "No message for too long"), idleMs),
    )
  }

  function openRoom(id: string, doc: Y.Doc): Room {
    const awareness = new awarenessProtocol.Awareness(doc)
    awareness.setLocalState(null)
    const room: Room = { doc, awareness, conns: new Map(), stale: new Set() }
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (appendUpdate(db, id, update) >= COMPACT_AT) tryCompact(id, doc)
      const relay = message(MESSAGE_SYNC, (encoder) => syncProtocol.writeUpdate(encoder, update))
      for (const conn of room.conns.keys()) if (conn !== origin) send(conn, relay)
    })
    awareness.on("update", ({ added, updated, removed }: AwarenessChange, origin: unknown) => {
      const controlled = room.conns.get(origin as WebSocket)
      if (controlled) {
        for (const clientId of added) controlled.add(clientId)
        for (const clientId of removed) controlled.delete(clientId)
      }
      const changed = [...added, ...updated, ...removed]
      const relay = message(MESSAGE_AWARENESS, (encoder) =>
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
        ),
      )
      for (const conn of room.conns.keys()) if (conn !== origin) send(conn, relay)
    })
    rooms.set(id, room)
    return room
  }

  function closeRoom(id: string, room: Room): void {
    rooms.delete(id)
    tryCompact(id, room.doc)
    room.awareness.destroy()
    room.doc.destroy()
  }

  function leave(id: string, room: Room, conn: WebSocket): void {
    forget(conn)
    if (rooms.get(id) !== room) return
    const controlled = room.conns.get(conn)
    if (controlled) {
      room.conns.delete(conn)
      awarenessProtocol.removeAwarenessStates(room.awareness, [...controlled], null)
    } else if (!room.stale.delete(conn)) return
    if (room.conns.size === 0 && room.stale.size === 0) closeRoom(id, room)
  }

  function receive(room: Room, conn: WebSocket, data: Uint8Array): void {
    const decoder = decoding.createDecoder(data)
    const type = decoding.readVarUint(decoder)
    if (type === MESSAGE_SYNC) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn)
      if (encoding.length(encoder) > 1) send(conn, encoding.toUint8Array(encoder))
    } else if (type === MESSAGE_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        room.awareness,
        decoding.readVarUint8Array(decoder),
        conn,
      )
    } else if (type === MESSAGE_PING) {
      send(conn, new Uint8Array([MESSAGE_PING]))
    }
  }

  /** A tab on a different build: apply what it sends, send it nothing, close it once flushed. */
  function receiveStale(room: Room, conn: WebSocket, data: Uint8Array): void {
    const decoder = decoding.createDecoder(data)
    if (decoding.readVarUint(decoder) !== MESSAGE_SYNC) return
    const ignored = encoding.createEncoder()
    const kind = syncProtocol.readSyncMessage(decoder, ignored, room.doc, conn)
    if (kind === syncProtocol.messageYjsSyncStep2) conn.close(4426, "outdated")
  }

  function connect(
    conn: WebSocket,
    id: string,
    tabBuild: string | null,
    request: IncomingMessage,
  ): void {
    const session = readSession(db, readCookie(request.headers.cookie, SESSION_COOKIE), now())
    if (!session) return conn.close(4401, "Session missing or expired")
    const stale = build !== null && tabBuild !== build
    let room = rooms.get(id)
    if (!room) {
      const doc = loadDoc(db, id)
      if (!doc) return conn.close(4404, "No such Macroplan")
      room = openRoom(id, doc)
    }
    const joined = room
    if (stale) joined.stale.add(conn)
    else joined.conns.set(conn, new Set())
    const remaining = new Date(session.expiresAt).getTime() - now().getTime()
    timers.set(
      conn,
      setTimeout(() => conn.close(4401, "Session expired"), Math.max(0, remaining)),
    )
    keepAlive(conn)
    if (stale) {
      grace.set(
        conn,
        setTimeout(() => conn.close(4426, "outdated"), staleGraceMs),
      )
    }
    conn.on("message", (data: Buffer) => {
      if (!joined.conns.has(conn) && !joined.stale.has(conn)) return
      keepAlive(conn)
      try {
        if (stale) receiveStale(joined, conn, new Uint8Array(data))
        else receive(joined, conn, new Uint8Array(data))
      } catch {
        conn.close(1003, "Unreadable message")
      }
    })
    conn.on("error", () => {})
    conn.on("close", () => leave(id, joined, conn))
    send(
      conn,
      message(MESSAGE_SYNC, (encoder) => syncProtocol.writeSyncStep1(encoder, joined.doc)),
    )
    const states = [...joined.awareness.getStates().keys()]
    if (!stale && states.length > 0) {
      send(
        conn,
        message(MESSAGE_AWARENESS, (encoder) =>
          encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(joined.awareness, states),
          ),
        ),
      )
    }
  }

  function onUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(request.url ?? "/", "http://localhost")
    const pathname = url.pathname
    const tabBuild = url.searchParams.get("v")
    const id = planId(pathname)
    if (id === null) {
      socket.destroy()
      return
    }
    if (!sameOrigin(request.headers.origin, request.headers.host)) {
      socket.on("error", () => {})
      socket.once("finish", () => socket.destroy())
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n")
      return
    }
    wss.handleUpgrade(request, socket, head, (conn) => connect(conn, id, tabBuild, request))
  }

  server.on("upgrade", onUpgrade)

  function evict(id: string, room: Room, drop: (conn: WebSocket) => void): void {
    const conns = [...room.conns.keys(), ...room.stale]
    room.conns.clear()
    room.stale.clear()
    closeRoom(id, room)
    for (const conn of conns) {
      forget(conn)
      drop(conn)
    }
  }

  return {
    closePlan(id) {
      const room = rooms.get(id)
      if (room) evict(id, room, (conn) => conn.close(4404, "No such Macroplan"))
    },
    close() {
      server.off("upgrade", onUpgrade)
      for (const [id, room] of [...rooms]) evict(id, room, (conn) => conn.terminate())
      for (const timer of [...timers.values(), ...idle.values(), ...grace.values()]) {
        clearTimeout(timer)
      }
      timers.clear()
      idle.clear()
      grace.clear()
      wss.close()
    },
  }
}
