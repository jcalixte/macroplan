import { describe, it, expect } from "vitest"
import example from "../../docs/macroplan.example.toml?raw"
import { planLink, planFromHash } from "./planLink"

// A one-character base, so slicing it off leaves the `#plan=…` hash.
const hashOf = async (source: string) => (await planLink(source, "x")).slice(1)

describe("planLink", () => {
  it("round-trips the example plan", async () => {
    const url = await planLink(example, "https://macroplan.bluebin.app/")
    expect(url).toMatch(/^https:\/\/macroplan\.bluebin\.app\/#plan=1\.[A-Za-z0-9_-]+$/)
    expect(await planFromHash(new URL(url).hash)).toBe(example)
  })

  it("compresses: the example's link is under 3,300 characters", async () => {
    expect((await planLink(example, "")).length).toBeLessThan(3300)
  })

  it("round-trips non-ASCII text", async () => {
    const src = 'title = "Refonte « paiement » — été 🚀"\n'
    expect(await planFromHash(await hashOf(src))).toBe(src)
  })

  it("round-trips an empty source", async () => {
    expect(await planFromHash(await hashOf(""))).toBe("")
  })

  it("returns null for a hash without a plan", async () => {
    expect(await planFromHash("")).toBeNull()
    expect(await planFromHash("#prefs")).toBeNull()
  })

  it("rejects an unknown link version", async () => {
    const hash = (await hashOf("a")).replace("#plan=1.", "#plan=2.")
    await expect(planFromHash(hash)).rejects.toThrow()
  })

  it("rejects a truncated payload", async () => {
    const hash = await hashOf(example)
    await expect(planFromHash(hash.slice(0, hash.length / 2))).rejects.toThrow()
  })

  it("rejects garbage", async () => {
    await expect(planFromHash("#plan=1.!!!")).rejects.toThrow()
    await expect(planFromHash("#plan=1.AAAA")).rejects.toThrow()
  })
})
