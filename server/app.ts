import { Hono } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import type { MiddlewareHandler } from "hono"
import {
  createSession,
  endSession,
  readSession,
  SESSION_COOKIE,
  SESSION_DAYS,
  verifyCredential,
} from "./auth.ts"
import type { Session } from "./auth.ts"
import type { Database } from "./db.ts"
import { libraryMeta, serveDist } from "./static.ts"

export interface Config {
  clientId: string
  domains: string[]
  staticRoot: string
  verify?: typeof verifyCredential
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
        return c.json({ email: session.email, name: session.name, expiresAt: session.expiresAt })
      } catch (error) {
        return c.json({ error: error instanceof Error ? error.message : "Sign-in refused" }, 403)
      }
    })

    app.post("/api/auth/signout", (c) => {
      endSession(db, getCookie(c, SESSION_COOKIE))
      deleteCookie(c, SESSION_COOKIE, { path: "/" })
      return c.body(null, 204)
    })

    app.get("/api/me", signedIn(db), (c) => {
      const { email, name, expiresAt } = c.get("session")
      return c.json({ email, name, expiresAt })
    })

    app.use("/api/plans*", signedIn(db))
    app.use("/api/archive*", signedIn(db))
  }

  app.get("*", serveDist(config.staticRoot, libraryMeta(config)))
  return app
}
