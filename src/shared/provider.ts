import * as decoding from "lib0/decoding"
import * as encoding from "lib0/encoding"
import { ref } from "vue"
import type { Ref } from "vue"
import * as awarenessProtocol from "y-protocols/awareness"
import * as syncProtocol from "y-protocols/sync"
import type * as Y from "yjs"

const MESSAGE_SYNC = 0
const MESSAGE_AWARENESS = 1
const MESSAGE_PING = 9
const OPEN = 1
const SIGNED_OUT = 4401
const GONE = 4404
const OUTDATED = 4426

export type PlanStatus = "connecting" | "live" | "offline" | "signed-out" | "gone" | "outdated"

export interface PlanConnection {
  status: Ref<PlanStatus>
  /** Local edits the server has not yet acknowledged (a pong after they were sent). */
  pending: Ref<boolean>
  destroy(): void
}

export interface ConnectOptions {
  url?: (id: string) => string
  WebSocketImpl?: typeof WebSocket
  pingMs?: number
  backoff?: (attempt: number) => number
  /** The build this tab runs; the server closes 4426 when it is older than its own. */
  build?: string
}

interface AwarenessChange {
  added: number[]
  updated: number[]
  removed: number[]
}

export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 30000)
}

function defaultUrl(id: string): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws"
  return `${scheme}://${location.host}/ws/${id}`
}

function frame(type: number, write: (encoder: encoding.Encoder) => void): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, type)
  write(encoder)
  return encoding.toUint8Array(encoder)
}

export function connectPlan(
  planId: string,
  doc: Y.Doc,
  awareness: awarenessProtocol.Awareness,
  opts: ConnectOptions = {},
): PlanConnection {
  const url = opts.url ?? defaultUrl
  const Impl = opts.WebSocketImpl ?? WebSocket
  const pingMs = opts.pingMs ?? 2000
  const backoff = opts.backoff ?? backoffMs
  const build = opts.build ?? __BUILD_ID__
  const status = ref<PlanStatus>("connecting")
  const pending = ref(false)
  const provider = {}
  // Local edits are counted; a pong acknowledges every edit sent before its ping,
  // since the server appends each update before it reads the next frame.
  let localSeq = 0
  let sentSeq = 0
  let pingSeq = 0
  let ackedSeq = 0

  let socket: WebSocket | null = null
  let attempt = 0
  let destroyed = false
  let pingTimer: ReturnType<typeof setInterval> | undefined
  let pongTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  function send(message: Uint8Array): void {
    if (socket && socket.readyState === OPEN) socket.send(message as Uint8Array<ArrayBuffer>)
  }

  function stopPing(): void {
    clearInterval(pingTimer)
    clearTimeout(pongTimer)
    pingTimer = undefined
    pongTimer = undefined
  }

  function forgetColleagues(): void {
    const others = [...awareness.getStates().keys()].filter((id) => id !== doc.clientID)
    awarenessProtocol.removeAwarenessStates(awareness, others, provider)
  }

  function detach(): void {
    stopPing()
    const old = socket
    socket = null
    if (!old) return
    old.onopen = old.onmessage = old.onclose = null
    old.onerror = () => {}
    try {
      old.close()
    } catch {
      // already closed
    }
  }

  function retry(): void {
    detach()
    forgetColleagues()
    status.value = "offline"
    const wait = backoff(attempt)
    attempt += 1
    retryTimer = setTimeout(open, wait)
  }

  function startPing(): void {
    pingTimer = setInterval(() => {
      if (!socket || socket.readyState !== OPEN || pongTimer !== undefined) return
      send(new Uint8Array([MESSAGE_PING]))
      pingSeq = sentSeq
      pongTimer = setTimeout(retry, pingMs)
    }, pingMs)
  }

  function receive(data: Uint8Array): void {
    const decoder = decoding.createDecoder(data)
    const type = decoding.readVarUint(decoder)
    if (type === MESSAGE_SYNC) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MESSAGE_SYNC)
      const kind = syncProtocol.readSyncMessage(decoder, encoder, doc, provider)
      if (encoding.length(encoder) > 1) send(encoding.toUint8Array(encoder))
      // Answering the server's step 1 sends every edit it lacks, offline ones included.
      if (kind === syncProtocol.messageYjsSyncStep1) sentSeq = localSeq
      if (kind === syncProtocol.messageYjsSyncStep2) {
        attempt = 0
        status.value = "live"
      }
    } else if (type === MESSAGE_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        awareness,
        decoding.readVarUint8Array(decoder),
        provider,
      )
    } else if (type === MESSAGE_PING) {
      clearTimeout(pongTimer)
      pongTimer = undefined
      ackedSeq = pingSeq
      pending.value = ackedSeq < localSeq
    }
  }

  function open(): void {
    if (destroyed) return
    status.value = "connecting"
    const current = new Impl(`${url(planId)}?v=${encodeURIComponent(build)}`)
    current.binaryType = "arraybuffer"
    socket = current
    current.onopen = () => {
      send(frame(MESSAGE_SYNC, (encoder) => syncProtocol.writeSyncStep1(encoder, doc)))
      if (awareness.getLocalState() !== null) {
        send(
          frame(MESSAGE_AWARENESS, (encoder) =>
            encoding.writeVarUint8Array(
              encoder,
              awarenessProtocol.encodeAwarenessUpdate(awareness, [doc.clientID]),
            ),
          ),
        )
      }
      startPing()
    }
    current.onmessage = (event: MessageEvent) => {
      try {
        receive(new Uint8Array(event.data as ArrayBuffer))
      } catch {
        // unreadable frame: ignore it
      }
    }
    current.onerror = () => {}
    current.onclose = (event: CloseEvent) => {
      socket = null
      stopPing()
      forgetColleagues()
      if (event.code === SIGNED_OUT) status.value = "signed-out"
      else if (event.code === GONE) status.value = "gone"
      else if (event.code === OUTDATED) status.value = "outdated"
      else retry()
    }
  }

  function onDoc(update: Uint8Array, origin: unknown): void {
    if (origin === provider) return
    localSeq += 1
    pending.value = true
    if (socket && socket.readyState === OPEN) {
      send(frame(MESSAGE_SYNC, (encoder) => syncProtocol.writeUpdate(encoder, update)))
      sentSeq = localSeq
    }
  }

  function onAwareness({ added, updated, removed }: AwarenessChange, origin: unknown): void {
    if (origin === provider) return
    const changed = [...added, ...updated, ...removed]
    send(
      frame(MESSAGE_AWARENESS, (encoder) =>
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
        ),
      ),
    )
  }

  doc.on("update", onDoc)
  awareness.on("update", onAwareness)
  open()

  return {
    status,
    pending,
    destroy() {
      destroyed = true
      clearTimeout(retryTimer)
      doc.off("update", onDoc)
      awareness.off("update", onAwareness)
      detach()
    },
  }
}
