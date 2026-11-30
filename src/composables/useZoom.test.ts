// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { useZoom, readZoom, ZOOM_KEY } from "./useZoom"

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe("readZoom", () => {
  it("is 100% when nothing is stored", () => {
    expect(readZoom()).toBe(1)
  })

  it("reads a stored level", () => {
    localStorage.setItem(ZOOM_KEY, "1.3")
    expect(readZoom()).toBe(1.3)
  })

  it.each(["2", "abc"])("falls back to 100%% for %s", (v) => {
    localStorage.setItem(ZOOM_KEY, v)
    expect(readZoom()).toBe(1)
  })
})

describe("useZoom", () => {
  it("zooms in one level and remembers it", () => {
    const z = useZoom()
    z.zoomIn()
    expect(z.zoom.value).toBe(1.15)
    expect(localStorage.getItem(ZOOM_KEY)).toBe("1.15")
  })

  it("stops zooming out at 85%", () => {
    const z = useZoom()
    z.zoomOut()
    expect(z.zoom.value).toBe(0.85)
    z.zoomOut()
    expect(z.zoom.value).toBe(0.85)
    expect(z.canZoomOut.value).toBe(false)
  })

  it("stops zooming in at 150%", () => {
    localStorage.setItem(ZOOM_KEY, "1.5")
    const z = useZoom()
    z.zoomIn()
    expect(z.zoom.value).toBe(1.5)
    expect(z.canZoomIn.value).toBe(false)
  })

  it("resets to 100% and forgets the level", () => {
    localStorage.setItem(ZOOM_KEY, "1.3")
    const z = useZoom()
    z.resetZoom()
    expect(z.zoom.value).toBe(1)
    expect(localStorage.getItem(ZOOM_KEY)).toBeNull()
  })

  it("still zooms when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    const z = useZoom()
    z.zoomIn()
    expect(z.zoom.value).toBe(1.15)
  })
})
