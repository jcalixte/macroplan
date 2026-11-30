import type { ComputedRef } from "vue"

export interface Person {
  clientId: number
  name: string
  email: string
  color: string
  /** Google profile photo, already checked by `safePicture`. */
  picture: string | null
  block: string | null
}

/** Another Colleague's caret in the source, as UTF-16 indexes into it. The
 *  caret is at `head`; `anchor` is the other end of the selection. */
export interface RemoteCaret {
  clientId: number
  name: string
  color: string
  picture: string | null
  anchor: number
  head: number
  /** When this caret last moved (ms epoch), not counting moves made by edits. */
  movedAt: number
}

/** What a shared Library hands the UI: who else is in the open plan. */
export interface PresenceView {
  people: ComputedRef<Person[]>
  byRow: ComputedRef<Map<string, Person[]>>
  clash: ComputedRef<Person | null>
  carets: ComputedRef<RemoteCaret[]>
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

/**
 * A profile photo URL safe to load: https on googleusercontent.com, else null.
 * Presence is whatever another tab publishes, so this is checked on arrival,
 * not only by the server that issued it.
 */
export function safePicture(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    return url.protocol === "https:" && host.endsWith(".googleusercontent.com") ? url.href : null
  } catch {
    return null
  }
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
