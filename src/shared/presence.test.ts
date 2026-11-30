// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from "vitest"
import { Awareness } from "y-protocols/awareness"
import * as Y from "yjs"
import {
  PALETTE,
  colorFor,
  contrast,
  firstName,
  initials,
  safePicture,
  textOn,
} from "../library/presenceView"
import { blockAt, caretState, throttle, usePresence } from "./presence"

const PLAN = [
  'title = "Plan"', // 0
  "", // 1
  "[[feature]]", // 2
  'name = "Payments"', // 3
  'area = "Platform"', // 4
  "", // 5
  "[[step]]", // 6
  'feature = "Payments"', // 7
  'name = "Vendor contract"', // 8
  "weeks = 2", // 9
  "", // 10
  "[[step]]", // 11
  "weeks = 1", // 12
  "name = 'Sign off'", // 13
  'parent = "Vendor contract"', // 14
  "feature = 'Payments'", // 15
  "", // 16
  "[[milestone]]", // 17
  'name = "Go-live"', // 18
  "", // 19
  "[[break]]", // 20
  'name = "Holiday"', // 21
].join("\n")

describe("blockAt", () => {
  it("finds the Feature block around a line", () => {
    expect(blockAt(PLAN, 2)).toBe("Payments")
    expect(blockAt(PLAN, 4)).toBe("Payments")
  })

  it("finds a Step block as Feature › Step", () => {
    expect(blockAt(PLAN, 6)).toBe("Payments › Vendor contract")
    expect(blockAt(PLAN, 9)).toBe("Payments › Vendor contract")
  })

  it("reads keys before and after the caret line, with either quote, for a nested Step", () => {
    expect(blockAt(PLAN, 11)).toBe("Payments › Sign off")
    expect(blockAt(PLAN, 12)).toBe("Payments › Sign off")
    expect(blockAt(PLAN, 16)).toBe("Payments › Sign off")
  })

  it("returns null in the preamble, a milestone or a break", () => {
    expect(blockAt(PLAN, 0)).toBeNull()
    expect(blockAt(PLAN, 1)).toBeNull()
    expect(blockAt(PLAN, 18)).toBeNull()
    expect(blockAt(PLAN, 21)).toBeNull()
  })

  it("gives a v2/v3 Feature with a parent the id of a Step of its root", () => {
    const legacy = [
      "[[feature]]",
      'name = "A"',
      "[[feature]]",
      'name = "B"',
      'parent = "A"',
      "[[feature]]",
      'name = "C"',
      'parent = "B"',
    ].join("\n")
    expect(blockAt(legacy, 7)).toBe("A › C")
  })

  it("is not fooled by an array line that looks like a header", () => {
    const src = ["[[milestone]]", 'name = "M"', "requires = [", '  ["x"],', "]"].join("\n")
    expect(blockAt(src, 3)).toBeNull()
  })
})

describe("chip colours", () => {
  it("gives every palette colour AA text", () => {
    expect(PALETTE).toHaveLength(8)
    for (const c of PALETTE) expect(contrast(c, textOn(c))).toBeGreaterThanOrEqual(4.5)
  })

  it("hashes an email to a stable palette colour", () => {
    expect(colorFor("Ada@Sezane.com")).toBe(colorFor("ada@sezane.com"))
    expect(PALETTE).toContain(colorFor("ada@sezane.com"))
  })

  it("loads only a Google profile photo over https", () => {
    const face = "https://lh3.googleusercontent.com/a/x=s96-c"
    expect(safePicture(face)).toBe(face)
    expect(safePicture("http://lh3.googleusercontent.com/a/x")).toBeNull()
    expect(safePicture("https://tracker.example.com/pixel.gif")).toBeNull()
    expect(safePicture("https://googleusercontent.com.evil.example/a.png")).toBeNull()
    expect(safePicture("javascript:alert(1)")).toBeNull()
    expect(safePicture({})).toBeNull()
  })

  it("names people", () => {
    expect(initials("Ada Lovelace")).toBe("AL")
    expect(initials("ada")).toBe("A")
    expect(firstName("Ada Lovelace")).toBe("Ada")
  })
})

function peer(name: string, email: string, block: string | null, doc = new Y.Doc()) {
  const a = new Awareness(doc)
  a.setLocalState({ user: { name, email, color: colorFor(email) }, block })
  return a
}

/** Copy `from`'s state into `to` as a remote client. */
function relay(from: Awareness, to: Awareness) {
  const { encodeAwarenessUpdate, applyAwarenessUpdate } = awarenessCodec
  applyAwarenessUpdate(to, encodeAwarenessUpdate(from, [from.clientID]), "remote")
}
import * as awarenessCodec from "y-protocols/awareness"

describe("usePresence", () => {
  const made: Awareness[] = []
  afterEach(() => made.splice(0).forEach((a) => a.destroy()))
  const track = (a: Awareness) => (made.push(a), a)

  it("lists other Colleagues and maps them to rows", () => {
    const me = track(peer("Ada", "ada@sezane.com", null))
    const bob = track(peer("Bob Ray", "bob@sezane.com", "Payments"))
    const cy = track(peer("Cy", "cy@sezane.com", "Payments › API"))
    const { people, byRow } = usePresence(me)
    expect(people.value).toEqual([])
    relay(bob, me)
    relay(cy, me)
    expect(people.value.map((p) => p.name).sort()).toEqual(["Bob Ray", "Cy"])
    expect(people.value.some((p) => p.email === "ada@sezane.com")).toBe(false)
    expect(byRow.value.get("Payments")?.[0].name).toBe("Bob Ray")
    expect(byRow.value.get("Payments › API")?.[0].name).toBe("Cy")
  })

  it("reports a clash when another Colleague is in my block", () => {
    const me = track(peer("Ada", "ada@sezane.com", "Payments"))
    const bob = track(peer("Bob", "bob@sezane.com", "Search"))
    const { clash } = usePresence(me)
    relay(bob, me)
    expect(clash.value).toBeNull()
    bob.setLocalStateField("block", "Payments")
    relay(bob, me)
    expect(clash.value?.name).toBe("Bob")
    me.setLocalStateField("block", "Search")
    expect(clash.value).toBeNull()
  })

  it("keeps a remote caret on its characters through edits made after it", () => {
    const doc = new Y.Doc()
    const text = doc.getText("source")
    text.insert(0, 'name = "Payments"')
    const me = track(new Awareness(doc))
    me.setLocalState({
      user: { name: "Ada", email: "ada@sezane.com", color: "#b91c1c" },
      block: null,
    })
    const bobDoc = new Y.Doc()
    Y.applyUpdate(bobDoc, Y.encodeStateAsUpdate(doc))
    const bob = track(peer("Bob Ray", "bob@sezane.com", null, bobDoc))
    const el = { selectionStart: 8, selectionEnd: 16, selectionDirection: "backward" }
    bob.setLocalStateField("caret", caretState(bobDoc.getText("source"), el as HTMLTextAreaElement))
    const { carets } = usePresence(me)
    relay(bob, me)
    expect(carets.value).toMatchObject([{ name: "Bob Ray", anchor: 16, head: 8 }])
    const movedAt = carets.value[0].movedAt
    text.insert(0, "# hi\n")
    expect(carets.value).toMatchObject([{ anchor: 21, head: 13, movedAt }])
  })

  it("shows my own second tab's caret, as the row chips show that tab", () => {
    const me = track(peer("Ada", "ada@sezane.com", null))
    const tabDoc = new Y.Doc()
    const tab = track(peer("Ada", "ada@sezane.com", null, tabDoc))
    const el = { selectionStart: 0, selectionEnd: 0, selectionDirection: "none" }
    tab.setLocalStateField("caret", caretState(tabDoc.getText("source"), el as HTMLTextAreaElement))
    const { carets } = usePresence(me)
    relay(tab, me)
    expect(carets.value).toMatchObject([{ clientId: tab.clientID, name: "Ada", head: 0 }])
  })

  it("drops a photo URL another tab publishes from outside Google", () => {
    const me = track(peer("Ada", "ada@sezane.com", null))
    const bob = track(peer("Bob", "bob@sezane.com", null))
    const user = { name: "Bob", email: "bob@sezane.com", color: "#1d4ed8" }
    const { people } = usePresence(me)
    bob.setLocalStateField("user", { ...user, picture: "https://tracker.example.com/p.gif" })
    relay(bob, me)
    expect(people.value[0].picture).toBeNull()
    const face = "https://lh3.googleusercontent.com/a/bob=s96-c"
    bob.setLocalStateField("user", { ...user, picture: face })
    relay(bob, me)
    expect(people.value[0].picture).toBe(face)
  })

  it("does not clash with my own second tab", () => {
    const me = track(peer("Ada", "ada@sezane.com", "Payments"))
    const tab = track(peer("Ada", "ada@sezane.com", "Payments"))
    const { clash } = usePresence(me)
    relay(tab, me)
    expect(clash.value).toBeNull()
  })
})

describe("throttle", () => {
  afterEach(() => vi.useRealTimers())

  it("runs at once, then at most every 250 ms with a trailing call", () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    const t = throttle(fn, 250)
    t.call()
    expect(fn).toHaveBeenCalledTimes(1)
    t.call()
    t.call()
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(250)
    expect(fn).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(1000)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
