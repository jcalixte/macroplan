// A plan link carries a Macroplan's whole source in the address fragment, which
// never reaches a server: `#plan=1.<payload>`, the payload being the UTF-8
// source through deflate-raw, in base64url without padding.

const PREFIX = "#plan="
const VERSION = "1"

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream) {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function toBase64url(bytes: Uint8Array): string {
  let binary = ""
  // Chunked: spreading a large array into fromCharCode overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url")
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

/** The link that opens `source`, on `base` (origin and path, no fragment). */
export async function planLink(source: string, base: string): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(source), new CompressionStream("deflate-raw"))
  return `${base}${PREFIX}${VERSION}.${toBase64url(packed)}`
}

/** The source a fragment carries, or null when it carries none. Rejects a
 *  link it cannot read: an unknown version, or a cut-off or corrupt payload. */
export async function planFromHash(hash: string): Promise<string | null> {
  if (!hash.startsWith(PREFIX)) return null
  const body = hash.slice(PREFIX.length)
  const dot = body.indexOf(".")
  if (dot === -1 || body.slice(0, dot) !== VERSION) throw new Error("unknown plan link version")
  const bytes = await pipe(
    fromBase64url(body.slice(dot + 1)),
    new DecompressionStream("deflate-raw"),
  )
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
}
