import type { Server } from "node:http"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { serve } from "@hono/node-server"
import type { ServerType } from "@hono/node-server"
import { createApp } from "./app.ts"
import type { Config } from "./app.ts"
import { openDatabase } from "./db.ts"
import { runMaintenance } from "./maintenance.ts"
import { attachSync } from "./sync.ts"

export function parseDomains(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain !== "")
}

function readBuild(staticRoot: string): string | null {
  try {
    const { build } = JSON.parse(readFileSync(resolve(staticRoot, "version.json"), "utf8"))
    return typeof build === "string" && build !== "" ? build : null
  } catch {
    return null
  }
}

export interface Running {
  server: ServerType
  stop(): Promise<void>
}

export function startServer(env: Record<string, string | undefined>): Running {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim()
  const domains = parseDomains(env.SIGN_IN_DOMAINS)
  if (clientId !== "" && domains.length === 0) {
    throw new Error("GOOGLE_CLIENT_ID is set but SIGN_IN_DOMAINS is empty")
  }
  const config: Config = {
    clientId,
    domains,
    staticRoot: resolve(env.MACROPLAN_STATIC || "dist"),
  }
  const db = clientId === "" ? null : openDatabase(env.MACROPLAN_DB || "/data/macroplan.db")
  let sync: ReturnType<typeof attachSync> | null = null
  config.onArchive = (id) => sync?.closePlan(id)
  const app = createApp(db, config)
  const server = serve({ fetch: app.fetch, port: Number(env.PORT || 8000), hostname: "::" })
  let maintenance: NodeJS.Timeout | null = null
  if (db) {
    sync = attachSync(server as Server, db, { build: readBuild(config.staticRoot) })
    const maintain = () => {
      try {
        runMaintenance(db)
      } catch (error) {
        console.error("maintenance failed", error)
      }
    }
    maintain()
    maintenance = setInterval(maintain, 60 * 60 * 1000)
    maintenance.unref()
  }
  return {
    server,
    stop: () =>
      new Promise<void>((done) => {
        if (maintenance) clearInterval(maintenance)
        sync?.close()
        server.close(() => {
          db?.close()
          done()
        })
        ;(server as Server).closeAllConnections()
      }),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const running = startServer(process.env)
    process.once("SIGTERM", () => {
      running.stop().then(
        () => process.exit(0),
        (error) => {
          console.error(error)
          process.exit(1)
        },
      )
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
