import { readFile } from "node:fs/promises"
import { extname, resolve, sep } from "node:path"
import type { Context } from "hono"
import type { Config } from "./app.ts"

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
}

const IMMUTABLE = "public, max-age=31536000, immutable"

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

export function libraryMeta(config: Config): string | null {
  if (config.clientId === "") return null
  const json = JSON.stringify({ clientId: config.clientId, domains: config.domains })
  return `<meta name="macroplan-library" content="${escapeAttribute(json)}">`
}

async function readFileIn(root: string, urlPath: string): Promise<Buffer | null> {
  let decoded: string
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  const base = resolve(root)
  const target = resolve(base, `.${decoded}`)
  if (!target.startsWith(base + sep)) return null
  try {
    return await readFile(target)
  } catch {
    return null
  }
}

export function serveDist(root: string, stamp: string | null) {
  return async (c: Context): Promise<Response> => {
    const path = c.req.path
    const shellPath = path.endsWith("/") || path === "/index.html"
    const file = shellPath ? null : await readFileIn(root, path)
    if (file) {
      const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream"
      const cache = path.startsWith("/assets/") ? IMMUTABLE : "no-cache"
      return new Response(new Uint8Array(file), {
        headers: { "content-type": type, "cache-control": cache },
      })
    }
    if (path.startsWith("/assets/")) {
      return new Response("Not found", {
        status: 404,
        headers: { "content-type": TYPES[".txt"], "cache-control": "no-cache" },
      })
    }
    const shell = await readFile(resolve(root, "index.html"), "utf8")
    const html = stamp === null ? shell : shell.replace("</head>", `${stamp}</head>`)
    return new Response(html, {
      headers: { "content-type": TYPES[".html"], "cache-control": "no-cache" },
    })
  }
}
