// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from "vitest"
import { readLibraryMode } from "./mode"

function stamp(content: string): void {
  const meta = document.createElement("meta")
  meta.name = "macroplan-library"
  meta.setAttribute("content", content)
  document.head.append(meta)
}

afterEach(() => {
  document.head.querySelectorAll('meta[name="macroplan-library"]').forEach((m) => m.remove())
})

describe("readLibraryMode", () => {
  it("reads a shared mode from the meta", () => {
    stamp(JSON.stringify({ clientId: "abc.apps.googleusercontent.com", domains: ["example.com"] }))
    expect(readLibraryMode(document, {})).toEqual({
      kind: "shared",
      clientId: "abc.apps.googleusercontent.com",
      domains: ["example.com"],
    })
  })

  it("falls back to private without a meta", () => {
    expect(readLibraryMode(document, {})).toEqual({ kind: "private" })
  })

  it("treats a malformed meta as private", () => {
    stamp("{not json")
    expect(readLibraryMode(document, {})).toEqual({ kind: "private" })
    document.head.querySelector('meta[name="macroplan-library"]')?.remove()
    stamp(JSON.stringify({ clientId: "", domains: ["example.com"] }))
    expect(readLibraryMode(document, {})).toEqual({ kind: "private" })
    document.head.querySelector('meta[name="macroplan-library"]')?.remove()
    stamp(JSON.stringify({ clientId: "abc", domains: "example.com" }))
    expect(readLibraryMode(document, {})).toEqual({ kind: "private" })
  })

  it("honours VITE_LIBRARY=shared in dev", () => {
    expect(
      readLibraryMode(document, {
        VITE_LIBRARY: "shared",
        VITE_GOOGLE_CLIENT_ID: "dev-client",
        VITE_SIGN_IN_DOMAINS: " Example.com , other.org ",
      }),
    ).toEqual({ kind: "shared", clientId: "dev-client", domains: ["example.com", "other.org"] })
  })
})
