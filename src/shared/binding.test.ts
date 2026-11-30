// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from "vitest"
import { nextTick, watch } from "vue"
import * as Y from "yjs"
import { createTextBinding, diffToChange, LOCAL } from "./binding"

/** Two docs wired to each other: every update reaches the peer immediately. */
function pair(initial = "") {
  const mine = new Y.Doc()
  const theirs = new Y.Doc()
  mine.on("update", (u: Uint8Array, origin: unknown) => {
    if (origin !== "peer") Y.applyUpdate(theirs, u, "peer")
  })
  theirs.on("update", (u: Uint8Array, origin: unknown) => {
    if (origin !== "peer") Y.applyUpdate(mine, u, "peer")
  })
  if (initial) theirs.getText("source").insert(0, initial)
  return { mine: mine.getText("source"), theirs: theirs.getText("source") }
}

/** A focused textarea that follows the binding's source like `:value` would. */
function editor(initial: string) {
  const { mine, theirs } = pair(initial)
  const ta = document.createElement("textarea")
  document.body.append(ta)
  const frames: (() => void)[] = []
  const binding = createTextBinding(mine, {
    textarea: () => ta,
    schedule: (cb) => frames.push(cb),
  })
  ta.value = binding.source.value
  watch(binding.source, (v) => (ta.value = v), { flush: "sync" })
  ta.focus()
  const frame = async () => {
    frames.splice(0).forEach((cb) => cb())
    await nextTick()
  }
  return { ta, binding, theirs, frames, frame }
}

afterEach(() => document.body.replaceChildren())

/** mulberry32: a tiny seeded PRNG so a failing run replays exactly. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe("diffToChange", () => {
  it("finds the single changed span", () => {
    // typing
    expect(diffToChange("title", "title =")).toEqual({ index: 5, remove: 0, insert: " =" })
    expect(diffToChange("ac", "abc")).toEqual({ index: 1, remove: 0, insert: "b" })
    // deleting
    expect(diffToChange("abc", "ac")).toEqual({ index: 1, remove: 1, insert: "" })
    expect(diffToChange("abc", "")).toEqual({ index: 0, remove: 3, insert: "" })
    // pasting over a selection
    expect(diffToChange("one two three", "one 2 three")).toEqual({
      index: 4,
      remove: 3,
      insert: "2",
    })
    // completion insert replacing the typed prefix
    expect(diffToChange("[feat]\nst", "[feat]\nstatus = ")).toEqual({
      index: 9,
      remove: 0,
      insert: "atus = ",
    })
    // repeated characters: prefix and suffix never overlap
    expect(diffToChange("aa", "aaa")).toEqual({ index: 2, remove: 0, insert: "a" })
    // a surrogate pair is never split
    expect(diffToChange("x😀", "x😃")).toEqual({ index: 1, remove: 2, insert: "😃" })
    expect(diffToChange("same", "same")).toBeNull()
  })
})

describe("createTextBinding", () => {
  it("writes a local edit as one change", () => {
    const { mine, theirs } = pair("hello world")
    const binding = createTextBinding(mine, { textarea: () => undefined, schedule: () => {} })
    const seen: { origin: unknown; delta: unknown }[] = []
    mine.observe((e, tr) => seen.push({ origin: tr.origin, delta: e.delta }))

    binding.setLocal("hello brave world")
    expect(seen).toEqual([{ origin: LOCAL, delta: [{ retain: 6 }, { insert: "brave " }] }])
    expect(theirs.toString()).toBe("hello brave world")
    expect(binding.source.value).toBe("hello brave world")

    binding.setLocal("hello brave world")
    expect(seen).toHaveLength(1)
  })

  it("three docs converge under random interleaved edits", () => {
    const rand = mulberry32(20261130)
    const int = (n: number) => Math.floor(rand() * n)
    const docs = [new Y.Doc(), new Y.Doc(), new Y.Doc()]
    const frames: (() => void)[][] = [[], [], []]
    const bindings = docs.map((doc, i) =>
      createTextBinding(doc.getText("source"), {
        textarea: () => undefined,
        schedule: (cb) => frames[i].push(cb),
      }),
    )
    let round = 0
    const inbox: { to: number; at: number; update: Uint8Array }[] = []
    docs.forEach((doc, from) =>
      doc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin === "net") return
        for (const to of [0, 1, 2]) if (to !== from) inbox.push({ to, at: round + int(6), update })
      }),
    )
    const deliver = (all: boolean) => {
      for (let k = inbox.length - 1; k >= 0; k--) {
        const j = int(k + 1)
        ;[inbox[k], inbox[j]] = [inbox[j], inbox[k]]
      }
      for (const m of inbox.splice(0)) {
        if (all || m.at <= round) Y.applyUpdate(docs[m.to], m.update, "net")
        else inbox.push(m)
      }
    }
    const alphabet = "ab\n=[]"
    for (round = 0; round < 200; round++) {
      const i = int(3)
      const text = bindings[i].source.value
      const at = int(text.length + 1)
      const next =
        rand() < 0.6 || text.length === 0
          ? text.slice(0, at) + alphabet[int(alphabet.length)].repeat(1 + int(3)) + text.slice(at)
          : text.slice(0, at) + text.slice(at + 1 + int(3))
      bindings[i].setLocal(next)
      // Whatever arrived before the frame, the author now sees exactly the doc.
      expect(bindings[i].source.value).toBe(docs[i].getText("source").toString())
      deliver(false)
      // Frames run late and out of step, so local edits land on stale sources.
      for (const f of frames) if (rand() < 0.5) f.splice(0).forEach((cb) => cb())
    }
    deliver(true)
    frames.forEach((f) => f.splice(0).forEach((cb) => cb()))

    const texts = docs.map((d) => d.getText("source").toString())
    expect(texts[0].length).toBeGreaterThan(0)
    expect(texts[1]).toBe(texts[0])
    expect(texts[2]).toBe(texts[0])
    expect(bindings.map((b) => b.source.value)).toEqual(texts)
  })

  it("keeps the caret on the same character under a remote insert before it", async () => {
    const { ta, theirs, frame } = editor("name = 1")
    ta.setSelectionRange(5, 5)
    theirs.insert(0, "# hi\n")
    await frame()
    expect(ta.value).toBe("# hi\nname = 1")
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([10, 10])
  })

  it("keeps the caret before a remote insert at the caret", async () => {
    const { ta, theirs, frame } = editor("ab")
    ta.setSelectionRange(1, 1)
    theirs.insert(1, "XYZ")
    await frame()
    expect(ta.value).toBe("aXYZb")
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([1, 1])
  })

  it("keeps a selection over the same characters", async () => {
    const { ta, theirs, frame } = editor("one two three")
    ta.setSelectionRange(4, 7)
    theirs.insert(0, ">> ")
    theirs.insert(7, "*")
    theirs.insert(11, "_")
    theirs.insert(18, "!")
    await frame()
    expect(ta.value).toBe(">> one *two_ three!")
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe("two")
  })

  it("collapses the caret into a remote deletion that spans it", async () => {
    const { ta, theirs, frame } = editor("keep [gone] keep")
    ta.setSelectionRange(8, 8)
    theirs.delete(5, 6)
    await frame()
    expect(ta.value).toBe("keep  keep")
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([5, 5])
  })

  it("leaves an unfocused editor unfocused", async () => {
    const { ta, theirs, frame } = editor("abc")
    ta.blur()
    theirs.insert(0, "x")
    await frame()
    expect(document.activeElement).not.toBe(ta)
  })

  it("batches remote edits into one source write per frame", async () => {
    const { binding, theirs, frames, frame } = editor("")
    let writes = 0
    watch(binding.source, () => writes++, { flush: "sync" })
    theirs.insert(0, "a")
    theirs.insert(1, "b")
    theirs.insert(2, "c")
    expect(frames).toHaveLength(1)
    expect(binding.source.value).toBe("")
    await frame()
    expect(writes).toBe(1)
    expect(binding.source.value).toBe("abc")
  })

  it("keeps remote text when a local edit lands before the frame", async () => {
    const { ta, binding, theirs, frame } = editor("ab")
    theirs.insert(0, "R")
    // The author types "x" after "b" before the remote frame ran.
    ta.value = "abx"
    ta.setSelectionRange(3, 3)
    binding.setLocal("abx")
    expect(binding.source.value).toBe("Rabx")
    await frame()
    expect(binding.source.value).toBe("Rabx")
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([4, 4])
  })

  it("keeps remote text typed inside a span the author replaces before the frame", () => {
    const { binding, theirs } = editor("abcdef")
    theirs.insert(3, "X")
    binding.setLocal("abZef") // pasted over "cd", which no longer sits together
    expect(binding.source.value).toBe("abZXef")
    expect(theirs.toString()).toBe("abZXef")
  })

  it("undoes only local edits", async () => {
    const { binding, theirs } = editor("")
    binding.setLocal("mine ")
    theirs.insert(0, "theirs ")
    binding.undo()
    expect(binding.source.value).toBe("theirs ")
    binding.redo()
    expect(binding.source.value).toBe("theirs mine ")
  })
})
