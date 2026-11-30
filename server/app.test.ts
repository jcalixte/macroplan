import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import { createApp } from "./app.ts"
import type { Config } from "./app.ts"
import { SESSION_COOKIE, SignInRefused } from "./auth.ts"
import type { Colleague } from "./auth.ts"
import { openDatabase } from "./db.ts"

const SHELL = "<html><head></head><body></body></html>"
const ORIGIN = "http://localhost"
const PICTURE = "https://lh3.googleusercontent.com/a/ada=s96-c"
const COLLEAGUE: Colleague = { sub: "s1", email: "ada@sezane.com", name: "Ada", picture: PICTURE }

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
    headers: { "content-type": "application/json", origin: ORIGIN },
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

  it("stamps /index.html in shared mode", async () => {
    const res = await shared().request("/index.html")
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-cache")
    expect(await res.text()).toContain('<meta name="macroplan-library"')
  })

  it("answers 404 for a missing asset instead of the shell", async () => {
    for (const app of [privateApp(), shared()]) {
      const res = await app.request("/assets/nope.js")
      expect(res.status).toBe(404)
      expect(await res.text()).not.toBe(SHELL)
    }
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
        throw new SignInRefused("Domain is not allowed")
      },
    })
    const { res, cookie } = await signIn(app)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Domain is not allowed" })
    expect(cookie).toBe("")
  })

  it("hides a token library's error behind a generic refusal", async () => {
    const app = shared({
      verify: async () => {
        throw new Error("JWS Protected Header is invalid")
      },
    })
    const { res, cookie } = await signIn(app)
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Sign-in refused" })
    expect(cookie).toBe("")
  })

  it("reports the signed-in Colleague on /api/me and 401 without a cookie", async () => {
    const app = shared()
    expect((await app.request("/api/me")).status).toBe(401)
    const { header } = await signIn(app)
    const res = await app.request("/api/me", { headers: { cookie: header } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      email: "ada@sezane.com",
      name: "Ada",
      picture: PICTURE,
    })
  })

  it("keeps a Colleague's language across sessions, and refuses an unknown one", async () => {
    const app = shared()
    const first = await signIn(app)
    expect(
      await (await app.request("/api/me", { headers: { cookie: first.header } })).json(),
    ).toMatchObject({ locale: null })
    const put = (locale: unknown, cookie = first.header) =>
      app.request("/api/preferences", {
        method: "PUT",
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ locale }),
      })
    expect((await put("de")).status).toBe(400)
    const ok = await put("fr")
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ locale: "fr" })
    const second = await signIn(app)
    expect(((await second.res.json()) as { locale: unknown }).locale).toBe("fr")
    expect(await (await put(null, second.header)).json()).toEqual({ locale: null })
    expect((await put("fr", "")).status).toBe(401)
  })

  it("signs out", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const out = await app.request("/api/auth/signout", {
      method: "POST",
      headers: { cookie: header, origin: ORIGIN },
    })
    expect(out.status).toBe(204)
    expect((await app.request("/api/me", { headers: { cookie: header } })).status).toBe(401)
  })

  it("reports healthy", async () => {
    expect(await (await privateApp().request("/healthz")).json()).toEqual({ ok: true })
    expect(await (await shared().request("/healthz")).json()).toEqual({ ok: true })
  })
})

describe("plan routes", () => {
  const json = (cookie: string, body?: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json", cookie, origin: ORIGIN },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  it("refuses every plan route without a session", async () => {
    const app = shared()
    for (const [method, path] of [
      ["GET", "/api/plans"],
      ["POST", "/api/plans"],
      ["POST", "/api/plans/x/archive"],
      ["POST", "/api/plans/x/restore"],
      ["GET", "/api/archive"],
    ]) {
      expect((await app.request(path, { method, headers: { origin: ORIGIN } })).status).toBe(401)
    }
  })

  it("creates, lists, archives and restores over HTTP", async () => {
    const app = shared()
    const { header } = await signIn(app)
    expect((await app.request("/api/plans", json(header, { source: 1 }))).status).toBe(400)
    const created = await app.request("/api/plans", json(header, { source: 'title = "Q3"' }))
    expect(created.status).toBe(201)
    const plan = (await created.json()) as { id: string }
    expect(plan).toMatchObject({ title: "Q3", creatorEmail: COLLEAGUE.email, mine: true })

    const list = await app.request("/api/plans", { headers: { cookie: header } })
    expect(await list.json()).toEqual([plan])

    expect((await app.request(`/api/plans/${plan.id}/archive`, json(header))).status).toBe(204)
    expect(await (await app.request("/api/plans", { headers: { cookie: header } })).json()).toEqual(
      [],
    )
    const archive = await app.request("/api/archive", { headers: { cookie: header } })
    expect(((await archive.json()) as { id: string }[]).map((p) => p.id)).toEqual([plan.id])

    expect((await app.request(`/api/plans/${plan.id}/restore`, json(header))).status).toBe(204)
    expect(await (await app.request("/api/plans", { headers: { cookie: header } })).json()).toEqual(
      [plan],
    )
    expect((await app.request("/api/plans/nope/archive", json(header))).status).toBe(404)
  })

  it("answers 403 when a non-Creator archives", async () => {
    const people: Record<string, Colleague> = {
      ada: COLLEAGUE,
      grace: { sub: "s2", email: "grace@sezane.com", name: "Grace", picture: null },
    }
    const app = shared({ verify: async (credential) => people[credential] })
    const login = async (credential: string) => {
      const res = await app.request("/api/auth/google", json("", { credential }))
      return (res.headers.get("set-cookie") ?? "").split(";")[0]
    }
    const ada = await login("ada")
    const grace = await login("grace")
    const plan = (await (await app.request("/api/plans", json(ada, { source: "" }))).json()) as {
      id: string
    }
    expect((await app.request(`/api/plans/${plan.id}/archive`, json(grace))).status).toBe(403)
    expect((await app.request(`/api/plans/${plan.id}/restore`, json(grace))).status).toBe(403)
  })

  it("calls onArchive after a Creator archives", async () => {
    const archived: string[] = []
    const people: Record<string, Colleague> = {
      ada: COLLEAGUE,
      grace: { sub: "s2", email: "grace@sezane.com", name: "Grace", picture: null },
    }
    const app = shared({
      verify: async (credential) => people[credential],
      onArchive: (id) => archived.push(id),
    })
    const login = async (credential: string) => {
      const res = await app.request("/api/auth/google", json("", { credential }))
      return (res.headers.get("set-cookie") ?? "").split(";")[0]
    }
    const ada = await login("ada")
    const grace = await login("grace")
    const plan = (await (await app.request("/api/plans", json(ada, { source: "" }))).json()) as {
      id: string
    }
    expect((await app.request(`/api/plans/${plan.id}/archive`, json(grace))).status).toBe(403)
    expect((await app.request("/api/plans/nope/archive", json(ada))).status).toBe(404)
    expect(archived).toEqual([])
    expect((await app.request(`/api/plans/${plan.id}/archive`, json(ada))).status).toBe(204)
    expect(archived).toEqual([plan.id])
  })

  it("answers 404 JSON on an unknown /api route instead of the app shell", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const res = await app.request("/api/nothing", { headers: { cookie: header } })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "not found" })
  })

  it("refuses an oversized plan body with 413", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const source = "x".repeat(2 * 1024 * 1024 + 1)
    const res = await app.request("/api/plans", json(header, { source }))
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: "Request body too large" })
  })

  it("refuses a POST from another origin", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const res = await app.request("/api/plans", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: header,
        origin: "https://evil.apoena.dev",
      },
      body: JSON.stringify({ source: "" }),
    })
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: "Cross-origin request refused" })
    const signOut = await app.request("/api/auth/signout", {
      method: "POST",
      headers: { cookie: header, origin: "https://evil.apoena.dev" },
    })
    expect(signOut.status).toBe(403)
    expect((await app.request("/api/me", { headers: { cookie: header } })).status).toBe(200)
  })

  it("refuses a POST without an origin", async () => {
    const app = shared()
    const { header } = await signIn(app)
    const res = await app.request("/api/plans", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: header },
      body: JSON.stringify({ source: "" }),
    })
    expect(res.status).toBe(403)
    const login = await app.request("/api/auth/google", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential: "token" }),
    })
    expect(login.status).toBe(403)
    expect(login.headers.get("set-cookie")).toBeNull()
  })
})
