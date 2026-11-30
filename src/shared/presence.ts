import { computed, ref, toValue, watch } from "vue"
import type { ComputedRef, MaybeRefOrGetter } from "vue"
import type { Awareness } from "y-protocols/awareness"
import { stepId } from "../model/parse"

export interface Person {
  clientId: number
  name: string
  email: string
  color: string
  block: string | null
}

/** What each Colleague publishes through Yjs awareness. */
export interface PresenceState {
  user: { name: string; email: string; color: string }
  block: string | null
}

/**
 * The 8 chip colours. Each reads with either white or near-black text at WCAG
 * AA (4.5:1) or better; `textOn` picks the one that does.
 */
export const PALETTE = [
  "#b91c1c",
  "#1d4ed8",
  "#15803d",
  "#6d28d9",
  "#fcd34d",
  "#5eead4",
  "#93c5fd",
  "#f9a8d4",
] as const

const INK = "#111827"
const WHITE = "#ffffff"

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** The text colour (white or near-black) with the better contrast on `background`. */
export function textOn(background: string): string {
  return contrast(background, WHITE) >= contrast(background, INK) ? WHITE : INK
}

/** A Colleague's colour: the palette entry their email hashes to. */
export function colorFor(email: string): string {
  let h = 2166136261
  for (const ch of email.trim().toLowerCase()) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619)
  return PALETTE[(h >>> 0) % PALETTE.length]
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  const letters = parts.length === 1 ? [parts[0]] : [parts[0], parts[parts.length - 1]]
  return letters.map((p) => p[0].toUpperCase()).join("")
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name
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

export function usePresence(awareness: MaybeRefOrGetter<Awareness | null>): {
  people: ComputedRef<Person[]>
  byRow: ComputedRef<Map<string, Person[]>>
  clash: ComputedRef<Person | null>
} {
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
      onCleanup(() => {
        a.off("change", bump)
        a.off("update", bump)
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
      out.push({ clientId, ...s.user, block: s.block ?? null })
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

  return { people, byRow, clash }
}
