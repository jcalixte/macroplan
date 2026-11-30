import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import { createApp } from "./app.ts"
import type { Config } from "./app.ts"
import { SESSION_COOKIE } from "./auth.ts"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"

const SHELL = "<html><head></head><body></body></html>"
const COLLEAGUE: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada" }

let root: string

beforeAll(() => {
  const parent = mkdtempSync(join(tmpdir(), "macroplan-"))
  root = join(parent, "dist")
  mkdirSync(root)
  writeFileSync(join(parent, "secret.txt"), "TOP-SECRET")
  writeFileSync(join(parent, "dist-evil.txt"), "TOP-SECRET")
  writeFileSync(join(root, "index.html"), SHELL)
  mkdirSync(join(root, "assets"))
  writeFileSync(join(root, "assets", "a.js"), "console.log(1)")
})

function shared(overrides: Partial<Config> = {}) {
  const config: Config = {
    clientId: "client-123",
    domains: ["sezane.com"],
    staticRoot: root,
    verify: async () => COLLEAGUE,
    ...overrides,
  }
  return createApp(openDatabase(":memory:"), config)
}

function privateApp() {
  return createApp(null, { clientId: "", domains: [], staticRoot: root })
}

async function signIn(app: ReturnType<typeof shared>) {
  const res = await app.request("/api/auth/google", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ credential: "token" }),
  })
  const cookie = res.headers.get("set-cookie") ?? ""
  return { res, cookie, header: cookie.split(";")[0] }
}

describe("static serving", () => {
  it("serves the app without a stamp in private mode", async () => {
    const res = await privateApp().request("/")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(SHELL)
  })

  it("answers 404 on every /api route in private mode", async () => {
    const app = privateApp()
    expect((await app.request("/api/me")).status).toBe(404)
    expect((await app.request("/api/auth/google", { method: "POST" })).status).toBe(404)
    expect((await app.request("/api/plans")).status).toBe(404)
  })

  it("stamps the mode into index.html in shared mode", async () => {
    const html = await (await shared().request("/")).text()
    const match = html.match(/<meta name="macroplan-library" content="([^"]*)">/)
    expect(match).not.toBeNull()
    const json = match![1].replaceAll("&quot;", '"').replaceAll("&amp;", "&")
    expect(JSON.parse(json)).toEqual({ clientId: "client-123", domains: ["sezane.com"] })
  })

  it("escapes the stamp's attribute", async () => {
    const html = await (await shared({ clientId: 'a"><script>x</script>' }).request("/")).text()
    expect(html).not.toContain("<script>")
    expect(html.match(/<meta name="macroplan-library" content="[^"]*">/)).not.toBeNull()
  })

  it("falls back to index.html for deep links like /abc-123", async () => {
    const res = await privateApp().request("/abc-123")
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(SHELL)
  })

  it("caches hashed assets for a year and the shell never", async () => {
    const app = privateApp()
    const asset = await app.request("/assets/a.js")
    expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    expect(asset.headers.get("content-type")).toContain("text/javascript")
    const shell = await app.request("/")
    expect(shell.headers.get("cache-control")).toBe("no-cache")
  })

  it("refuses a path outside the static root", async () => {
    const app = privateApp()
    for (const path of ["/..%2fsecret.txt", "/%2e%2e%2fsecret.txt", "/..%2fdist-evil.txt"]) {
      const res = await app.request(path)
      const body = await res.text()
      expect(res.status).toBe(200)
      expect(body).toBe(SHELL)
      expect(body).not.toContain("TOP-SECRET")
    }
  })
})

describe("auth routes", () => {
  it("signs a Colleague in and sets a 7-day httpOnly cookie", async () => {
    const { res, cookie } = await signIn(shared())
    expect(res.status).toBe(200)
    const body = (await res.json()) as { expiresAt: unknown }
    expect(body).toMatchObject({ email: "ada@sezane.com", name: "Ada" })
    expect(typeof body.expiresAt).toBe("string")
    expect(cookie).toContain(`${SESSION_COOKIE}=`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("Max-Age=604800")
    expect(cookie).toContain("SameSite=Lax")
  })

  it("refuses sign-in with 403 when verification throws", async () => {
    const app = shared({
      verify: async () => {
        throw new Error("Domain is not allowed")
      },
    })
    const { res, cookie } = await signIn(app)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Domain is not allowed" })
    expect(cookie).toBe("")
  })

  it("reports the signed-in Colleague on /api/me and 401 without a cookie", async () => {
    const app = shared()
    expect((await app.request("/api/me")).status).toBe(401)
    const { header } = await signIn(app)
    const res = await app.request("/api/me", { headers: { cookie: header } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ email: "ada@sezane.com", name: "Ada" })
  })

  it("signs out", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const out = await app.request("/api/auth/signout", {
      method: "POST",
      headers: { cookie: header },
    })
    expect(out.status).toBe(204)
    expect((await app.request("/api/me", { headers: { cookie: header } })).status).toBe(401)
  })

  it("reports healthy", async () => {
    expect(await (await privateApp().request("/healthz")).json()).toEqual({ ok: true })
    expect(await (await shared().request("/healthz")).json()).toEqual({ ok: true })
  })
})
