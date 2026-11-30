import { computed, ref, toValue, watch } from "vue"
import type { MaybeRefOrGetter } from "vue"
import type { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"
import { stepId } from "../model/parse"
import { safePicture } from "../library/presenceView"
import type { Person, PresenceView, RemoteCaret } from "../library/presenceView"

/** A selection as Yjs relative positions (JSON), so it stays on its characters
 *  through everyone's edits. */
export interface CaretState {
  anchor: unknown
  head: unknown
}

/** What each Colleague publishes through Yjs awareness. */
export interface PresenceState {
  user: { name: string; email: string; color: string; picture?: string | null }
  block: string | null
  caret?: CaretState | null
}

/** The textarea's selection as relative positions in `ytext`. */
export function caretState(ytext: Y.Text, el: HTMLTextAreaElement): CaretState {
  const backward = el.selectionDirection === "backward"
  const [anchor, head] = backward
    ? [el.selectionEnd, el.selectionStart]
    : [el.selectionStart, el.selectionEnd]
  const rel = (i: number) =>
    Y.relativePositionToJSON(Y.createRelativePositionFromTypeIndex(ytext, i)) as unknown
  return { anchor: rel(anchor), head: rel(head) }
}

function resolve(doc: Y.Doc, json: unknown): number | null {
  if (!json || typeof json !== "object") return null
  try {
    const abs = Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(json),
      doc,
    )
    return abs ? abs.index : null
  } catch {
    return null
  }
}

// ── blockAt ───────────────────────────────────────────────────────────────────

interface Block {
  kind: string
  from: number
  to: number
  name?: string
  feature?: string
  parent?: string
}

// A table header: `[[step]]` or `[name]`. A bare identifier only, so a line of
// a multi-line array such as `["a", "b"],` is never taken for one.
const HEADER = /^\s*\[\[?\s*([A-Za-z_][\w.-]*)\s*\]\]?\s*(#.*)?$/
const KEY = /^\s*(name|feature|parent)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/

function unescape(s: string): string {
  try {
    return JSON.parse(`"${s}"`) as string
  } catch {
    return s
  }
}

function blocksOf(lines: string[]): Block[] {
  const blocks: Block[] = []
  let cur: Block | null = null
  lines.forEach((text, i) => {
    const head = HEADER.exec(text)
    if (head) {
      if (cur) cur.to = i - 1
      cur = { kind: head[1], from: i, to: lines.length - 1 }
      blocks.push(cur)
      return
    }
    const key = cur && KEY.exec(text)
    if (cur && key) {
      const value = key[2] !== undefined ? unescape(key[2]) : key[3]
      const field = key[1] as "name" | "feature" | "parent"
      cur[field] ??= value
    }
  })
  return blocks
}

/**
 * The grid row id of the `[[feature]]` or `[[step]]` block holding the 0-based
 * `line`, or null in the preamble, a milestone, a break or any other table.
 *
 * Plain line scanning, no TOML parser. A Step is `Feature › Step`, whatever its
 * `parent` (as `stepId` builds it). A v2/v3 `[[feature]]` with `parent` is a Step
 * of the root of its parent chain, found by walking the `name`/`parent` pairs of
 * the other blocks. Multi-line strings that mimic a header are not handled.
 */
export function blockAt(source: string, line: number): string | null {
  const blocks = blocksOf(source.split("\n"))
  const block = blocks.find((b) => line >= b.from && line <= b.to)
  if (!block || block.name === undefined) return null
  if (block.kind === "step")
    return block.feature === undefined ? null : stepId(block.feature, block.name)
  if (block.kind !== "feature") return null
  if (block.parent === undefined) return block.name
  const parentOf = new Map<string, string | undefined>()
  for (const b of blocks) {
    if (b.kind === "feature" && b.name !== undefined) parentOf.set(b.name, b.parent)
  }
  const seen = new Set<string>([block.name])
  let root = block.parent
  while (parentOf.get(root) !== undefined && !seen.has(root)) {
    seen.add(root)
    root = parentOf.get(root)!
  }
  return stepId(root, block.name)
}

// ── Throttle ──────────────────────────────────────────────────────────────────

/** At most one call per `ms`, the first at once and a trailing one for the rest. */
export function throttle(fn: () => void, ms: number): { call: () => void; cancel: () => void } {
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = () => {
    timer = undefined
    last = Date.now()
    fn()
  }
  return {
    call() {
      if (timer !== undefined) return
      const wait = last + ms - Date.now()
      if (wait <= 0) run()
      else timer = setTimeout(run, wait)
    },
    cancel() {
      clearTimeout(timer)
      timer = undefined
    },
  }
}

// ── usePresence ───────────────────────────────────────────────────────────────

export function usePresence(awareness: MaybeRefOrGetter<Awareness | null>): PresenceView {
  // Awareness is not reactive: every change bumps this so the computeds re-read it.
  const tick = ref(0)
  watch(
    () => toValue(awareness),
    (a, _old, onCleanup) => {
      tick.value++
      if (!a) return
      const bump = () => tick.value++
      a.on("change", bump)
      a.on("update", bump)
      // Text edits move carets without any awareness change.
      a.doc.on("update", bump)
      onCleanup(() => {
        a.off("change", bump)
        a.off("update", bump)
        a.doc.off("update", bump)
      })
    },
    { immediate: true, flush: "sync" },
  )

  const local = computed<{ email: string; block: string | null } | null>(() => {
    void tick.value
    const a = toValue(awareness)
    const s = a?.getLocalState() as Partial<PresenceState> | null | undefined
    return s?.user ? { email: s.user.email, block: s.block ?? null } : null
  })

  const people = computed<Person[]>(() => {
    void tick.value
    const a = toValue(awareness)
    if (!a) return []
    const out: Person[] = []
    for (const [clientId, raw] of a.getStates()) {
      const s = raw as Partial<PresenceState>
      if (clientId === a.clientID || !s.user) continue
      const { name, email, color } = s.user
      const picture = safePicture(s.user.picture)
      out.push({ clientId, name, email, color, picture, block: s.block ?? null })
    }
    return out.sort((x, y) => x.clientId - y.clientId)
  })

  const byRow = computed(() => {
    const map = new Map<string, Person[]>()
    for (const p of people.value) {
      if (p.block === null) continue
      map.set(p.block, [...(map.get(p.block) ?? []), p])
    }
    return map
  })

  // The same Colleague in a second tab is not a clash.
  const clash = computed(() => {
    const me = local.value
    if (!me || me.block === null) return null
    return people.value.find((p) => p.block === me.block && p.email !== me.email) ?? null
  })

  // The published caret of each client the last time it changed, and when.
  const moves = new Map<number, { key: string; at: number }>()

  // Another tab of the same Colleague is not someone else's caret.
  const carets = computed<RemoteCaret[]>(() => {
    void tick.value
    const a = toValue(awareness)
    const me = local.value
    if (!a) return []
    const out: RemoteCaret[] = []
    const seen = new Set<number>()
    for (const [clientId, raw] of a.getStates()) {
      const s = raw as Partial<PresenceState>
      if (clientId === a.clientID || !s.user || !s.caret) continue
      if (me && s.user.email === me.email) continue
      const anchor = resolve(a.doc, s.caret.anchor)
      const head = resolve(a.doc, s.caret.head)
      if (anchor === null || head === null) continue
      seen.add(clientId)
      const key = JSON.stringify(s.caret)
      let move = moves.get(clientId)
      if (move?.key !== key) {
        move = { key, at: Date.now() }
        moves.set(clientId, move)
      }
      const { name, color } = s.user
      const picture = safePicture(s.user.picture)
      out.push({ clientId, name, color, picture, anchor, head, movedAt: move.at })
    }
    for (const id of moves.keys()) if (!seen.has(id)) moves.delete(id)
    return out.sort((x, y) => x.clientId - y.clientId)
  })

  return { people, byRow, clash, carets }
}
