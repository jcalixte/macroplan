import { nextTick, ref, type Ref } from "vue"
import * as Y from "yjs"

/** Origin of every transaction this copy's author makes; the only one undo tracks. */
export const LOCAL = Symbol("local")

type Delta = Y.YTextEvent["delta"]
type Change = { index: number; remove: number; insert: string }

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff
const insertLength = (insert: unknown) => (typeof insert === "string" ? insert.length : 1)

/** The one span that differs between `prev` and `next`: common prefix, then
 *  common suffix, never splitting a surrogate pair. Null when they are equal. */
export function diffToChange(prev: string, next: string): Change | null {
  if (prev === next) return null
  const max = Math.min(prev.length, next.length)
  let start = 0
  while (start < max && prev.charCodeAt(start) === next.charCodeAt(start)) start++
  if (start > 0 && isHigh(prev.charCodeAt(start - 1))) start--
  let end = 0
  while (
    end < max - start &&
    prev.charCodeAt(prev.length - 1 - end) === next.charCodeAt(next.length - 1 - end)
  )
    end++
  if (end > 0 && isLow(prev.charCodeAt(prev.length - end))) end--
  return {
    index: start,
    remove: prev.length - end - start,
    insert: next.slice(start, next.length - end),
  }
}

/** Where `index` lands once `delta` is applied. An insert exactly at `index`
 *  leaves it before the insertion, unless `stickAfter`; a delete spanning it
 *  moves it to the delete's start. */
export function transformIndex(index: number, delta: Delta, stickAfter = false): number {
  let cursor = 0 // in the coordinates before the delta
  let moved = index
  for (const op of delta) {
    if (op.insert !== undefined) {
      if (cursor < index || (stickAfter && cursor === index)) moved += insertLength(op.insert)
      else break
    } else if (op.delete !== undefined) {
      if (cursor >= index) break
      moved -= Math.min(op.delete, index - cursor)
      cursor += op.delete
    } else if (op.retain !== undefined) {
      cursor += op.retain
      if (cursor > index) break
    }
  }
  return moved
}

/** The parts of `ranges` that survive `delta`, in the coordinates after it. */
function mapRanges(ranges: [number, number][], delta: Delta): [number, number][] {
  const out: [number, number][] = []
  let cursor = 0
  let pos = 0
  const keep = (n: number) => {
    for (const [a, b] of ranges) {
      const from = Math.max(a, cursor)
      const to = Math.min(b, cursor + n)
      if (from < to) out.push([pos + from - cursor, pos + to - cursor])
    }
    cursor += n
    pos += n
  }
  for (const op of delta) {
    if (op.insert !== undefined) pos += insertLength(op.insert)
    else if (op.delete !== undefined) cursor += op.delete
    else if (op.retain !== undefined) keep(op.retain)
  }
  keep(Infinity)
  return out
}

type Selection = {
  el: HTMLTextAreaElement
  start: number
  end: number
  dir: HTMLTextAreaElement["selectionDirection"]
}

/**
 * Bind a source textarea to `ytext`. Local edits go to Yjs as one change with
 * origin LOCAL; remote ones are batched into one `source` write per frame, and
 * the caret and selection are carried through them so they stay on the same
 * characters.
 */
export function createTextBinding(
  ytext: Y.Text,
  opts: {
    textarea: () => HTMLTextAreaElement | undefined
    schedule?: (cb: () => void) => void
  },
): {
  source: Ref<string>
  setLocal(next: string): void
  undo(): void
  redo(): void
  destroy(): void
} {
  const schedule = opts.schedule ?? ((cb: () => void) => requestAnimationFrame(() => cb()))
  const source = ref(ytext.toString())
  const undoManager = new Y.UndoManager(ytext, { trackedOrigins: new Set([LOCAL]) })
  // Deltas Yjs has applied that `source` (and so the textarea) has not shown yet.
  let pending: Delta[] = []
  let scheduled = false
  let destroyed = false

  const observer = (event: Y.YTextEvent, tr: Y.Transaction) => {
    if (tr.origin === LOCAL) return
    pending.push(event.delta)
    if (scheduled) return
    scheduled = true
    schedule(() => {
      scheduled = false
      if (!destroyed) flush()
    })
  }
  ytext.observe(observer)

  function readSelection(): Selection | null {
    const el = opts.textarea()
    if (!el) return null
    return { el, start: el.selectionStart, end: el.selectionEnd, dir: el.selectionDirection }
  }

  /** Put the carried selection back once Vue has patched the textarea's value.
   *  Only a focused editor is touched, so a remote edit never steals focus. */
  function restore(sel: Selection | null, map: (index: number, stickAfter: boolean) => number) {
    if (!sel) return
    const collapsed = sel.start === sel.end
    // A non-empty selection stays on its characters: text typed at either edge
    // lands outside it. A collapsed one stays collapsed.
    const start = map(sel.start, !collapsed)
    const end = collapsed ? start : Math.max(start, map(sel.end, false))
    nextTick(() => {
      if (!destroyed && document.activeElement === sel.el)
        sel.el.setSelectionRange(start, end, sel.dir ?? undefined)
    })
  }

  function flush() {
    if (pending.length === 0) return
    const deltas = pending
    pending = []
    const sel = readSelection()
    source.value = ytext.toString()
    restore(sel, (i, after) => deltas.reduce((x, d) => transformIndex(x, d, after), i))
  }

  function setLocal(next: string) {
    const change = diffToChange(source.value, next)
    if (!change) return
    const doc = ytext.doc!
    if (pending.length === 0) {
      doc.transact(() => {
        if (change.remove) ytext.delete(change.index, change.remove)
        if (change.insert) ytext.insert(change.index, change.insert)
      }, LOCAL)
      source.value = next
      return
    }

    // Remote edits arrived that the textarea has not shown yet: `change` is
    // against the stale `source`. Carry it through them so no remote text is
    // overwritten, then show the merged text at once.
    const deltas = pending
    pending = []
    const map = (i: number, after = false) =>
      deltas.reduce((x, d) => transformIndex(x, d, after), i)
    const at = map(change.index)
    const survivors = deltas.reduce(mapRanges, [[change.index, change.index + change.remove]] as [
      number,
      number,
    ][])
    const removed = survivors.reduce((n, [a, b]) => n + b - a, 0)
    const sel = readSelection()
    doc.transact(() => {
      for (const [a, b] of [...survivors].sort((x, y) => y[0] - x[0])) ytext.delete(a, b - a)
      if (change.insert) ytext.insert(at, change.insert)
    }, LOCAL)
    source.value = ytext.toString()

    // The selection is in the coordinates of `next` (stale source + this change).
    const len = change.insert.length
    restore(sel, (c, after) => {
      if (c < change.index) return map(c, after)
      if (c <= change.index + len) return at + c - change.index
      return map(c - len + change.remove, after) - removed + len
    })
  }

  return {
    source,
    setLocal,
    undo() {
      undoManager.undo()
      flush()
    },
    redo() {
      undoManager.redo()
      flush()
    },
    destroy() {
      destroyed = true
      pending = []
      ytext.unobserve(observer)
      undoManager.destroy()
    },
  }
}
