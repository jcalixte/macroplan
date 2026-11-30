// After `pnpm build`: walk the JS statically reachable from dist/index.html and
// fail if any of it belongs to the shared Library. Dynamic `import("…")` is the
// lazy seam and is not followed.
import { readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

const DIST = resolve(process.argv[2] ?? "dist")
const FORBIDDEN = [
  "macroplan-shared-chunk",
  "Yjs was already imported",
  "A new version of Macroplan is out",
]

const html = readFileSync(join(DIST, "index.html"), "utf8")
const entries = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+\.js)"/g)].map((m) =>
  join(DIST, m[1].replace(/^\//, "")),
)
if (entries.length === 0) {
  console.error("check-private-bundle: no module script in dist/index.html")
  process.exit(1)
}

const STATIC_IMPORT = /\b(?:from|import)\s*["'](\.{1,2}\/[^"']+\.js)["']/g
const seen = new Set()
const queue = [...entries]
let bytes = 0
while (queue.length > 0) {
  const file = queue.pop()
  if (seen.has(file)) continue
  seen.add(file)
  const code = readFileSync(file, "utf8")
  bytes += Buffer.byteLength(code)
  const hit = FORBIDDEN.find((s) => code.includes(s))
  if (hit) {
    console.error(
      `private bundle leaks the shared Library: ${relative(DIST, file)} contains "${hit}"`,
    )
    process.exit(1)
  }
  for (const m of code.matchAll(STATIC_IMPORT)) queue.push(resolve(dirname(file), m[1]))
}

console.log(`private bundle clean: ${seen.size} files, ${bytes} bytes reachable`)
