export type LibraryMode =
  | { kind: "private" }
  | { kind: "shared"; clientId: string; domains: string[] }

interface ModeEnv {
  VITE_LIBRARY?: string
  VITE_GOOGLE_CLIENT_ID?: string
  VITE_SIGN_IN_DOMAINS?: string
}

const PRIVATE: LibraryMode = { kind: "private" }

function shared(clientId: unknown, domains: unknown): LibraryMode {
  if (typeof clientId !== "string" || clientId === "") return PRIVATE
  if (!Array.isArray(domains) || !domains.every((d) => typeof d === "string")) return PRIVATE
  const list = domains.map((d) => d.trim().toLowerCase()).filter((d) => d !== "")
  return list.length > 0 ? { kind: "shared", clientId, domains: list } : PRIVATE
}

/**
 * Which Library this page runs: the server stamps a shared one into a
 * `<meta name="macroplan-library">` (HTML-escaped JSON). Without it, the dev
 * env may ask for a shared one; anything malformed falls back to private.
 */
export function readLibraryMode(
  doc: Document = document,
  env: ModeEnv = import.meta.env,
): LibraryMode {
  const meta = doc.querySelector('meta[name="macroplan-library"]')
  if (meta) {
    try {
      const data: unknown = JSON.parse(meta.getAttribute("content") ?? "")
      if (typeof data !== "object" || data === null) return PRIVATE
      const { clientId, domains } = data as Record<string, unknown>
      return shared(clientId, domains)
    } catch {
      return PRIVATE
    }
  }
  if (env.VITE_LIBRARY !== "shared") return PRIVATE
  return shared(env.VITE_GOOGLE_CLIENT_ID, (env.VITE_SIGN_IN_DOMAINS ?? "").split(","))
}
