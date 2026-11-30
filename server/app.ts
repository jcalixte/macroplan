import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import type { Context, MiddlewareHandler } from "hono"
import {
  createSession,
  endSession,
  readSession,
  SESSION_COOKIE,
  SESSION_DAYS,
  SignInRefused,
  verifyCredential,
} from "./auth.ts"
import type { Session } from "./auth.ts"
import type { Database } from "./db.ts"
import { MAX_BODY_BYTES, sameOrigin } from "./origin.ts"
import { archivePlan, createPlan, listArchive, listPlans, restorePlan } from "./plans.ts"
import { isLocale, readPreferences, writePreferences } from "./preferences.ts"
import { libraryMeta, serveDist } from "./static.ts"

export interface Config {
  clientId: string
  domains: string[]
  staticRoot: string
  verify?: typeof verifyCredential
  onArchive?: (id: string) => void
}

export type Env = { Variables: { session: Session } }

export function signedIn(db: Database): MiddlewareHandler<Env> {
  return async (c, next) => {
    const session = readSession(db, getCookie(c, SESSION_COOKIE))
    if (!session) return c.json({ error: "Sign in first" }, 401)
    c.set("session", session)
    await next()
  }
}

function secure(forwardedProto: string | undefined, url: string): boolean {
  return (forwardedProto ?? new URL(url).protocol.replace(":", "")) === "https"
}

export function createApp(db: Database | null, config: Config): Hono<Env> {
  const app = new Hono<Env>()

  app.get("/healthz", (c) => c.json({ ok: true }))

  if (db === null) {
    app.all("/api/*", (c) => c.notFound())
  } else {
    const verify = config.verify ?? verifyCredential

    app.use("/api/*", async (c, next) => {
      if (c.req.method === "GET" || c.req.method === "HEAD") return next()
      const host = c.req.header("host") ?? new URL(c.req.url).host
      if (!sameOrigin(c.req.header("origin"), host)) {
        return c.json({ error: "Cross-origin request refused" }, 403)
      }
      return next()
    })
    app.use(
      "/api/*",
      bodyLimit({
        maxSize: MAX_BODY_BYTES,
        onError: (c) => c.json({ error: "Request body too large" }, 413),
      }),
    )

    app.post("/api/auth/google", async (c) => {
      const body = await c.req.json().catch(() => null)
      const credential = typeof body?.credential === "string" ? body.credential : ""
      try {
        const colleague = await verify(credential, config.clientId, config.domains)
        const session = createSession(db, colleague)
        setCookie(c, SESSION_COOKIE, session.id, {
          httpOnly: true,
          sameSite: "Lax",
          secure: secure(c.req.header("x-forwarded-proto"), c.req.url),
          path: "/",
          maxAge: SESSION_DAYS * 24 * 60 * 60,
        })
        const { email, name, picture, expiresAt } = session
        const { locale } = readPreferences(db, session.sub)
        return c.json({ email, name, picture, expiresAt, locale })
      } catch (error) {
        return c.json(
          { error: error instanceof SignInRefused ? error.message : "Sign-in refused" },
          403,
        )
      }
    })

    app.post("/api/auth/signout", (c) => {
      endSession(db, getCookie(c, SESSION_COOKIE))
      deleteCookie(c, SESSION_COOKIE, { path: "/" })
      return c.body(null, 204)
    })

    app.get("/api/me", signedIn(db), (c) => {
      const { sub, email, name, picture, expiresAt } = c.get("session")
      const { locale } = readPreferences(db, sub)
      return c.json({ email, name, picture, expiresAt, locale })
    })

    app.put("/api/preferences", signedIn(db), async (c) => {
      const body = await c.req.json().catch(() => null)
      const locale: unknown = body?.locale
      if (locale !== null && !isLocale(locale)) {
        return c.json({ error: "locale must be one of en, fr, or null" }, 400)
      }
      return c.json(writePreferences(db, c.get("session").sub, { locale }))
    })

    app.use("/api/plans*", signedIn(db))
    app.use("/api/archive*", signedIn(db))

    app.get("/api/plans", (c) => c.json(listPlans(db, c.get("session").sub)))

    app.post("/api/plans", async (c) => {
      const body = await c.req.json().catch(() => null)
      if (typeof body?.source !== "string") return c.json({ error: "source must be a string" }, 400)
      return c.json(createPlan(db, c.get("session"), body.source), 201)
    })

    const outcome = (result: "ok" | "not-found" | "forbidden", c: Context<Env>) =>
      result === "ok"
        ? c.body(null, 204)
        : result === "forbidden"
          ? c.json({ error: "Only its Creator can do that" }, 403)
          : c.json({ error: "not found" }, 404)

    app.post("/api/plans/:id/archive", (c) => {
      const id = c.req.param("id")
      const result = archivePlan(db, id, c.get("session").sub)
      if (result === "ok") config.onArchive?.(id)
      return outcome(result, c)
    })
    app.post("/api/plans/:id/restore", (c) =>
      outcome(restorePlan(db, c.req.param("id"), c.get("session").sub), c),
    )

    app.get("/api/archive", (c) => c.json(listArchive(db, c.get("session").sub)))

    app.all("/api/*", (c) => c.json({ error: "not found" }, 404))
  }

  app.get("*", serveDist(config.staticRoot, libraryMeta(config)))
  return app
}
