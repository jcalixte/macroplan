import { randomUUID } from "node:crypto"
import { createRemoteJWKSet, jwtVerify } from "jose"
import type { JWTPayload, JWTVerifyGetKey } from "jose"
import type { Database } from "./db.ts"

export const SESSION_DAYS = 7
export const SESSION_COOKIE = "macroplan_session"

const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"]
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const DAY_MS = 24 * 60 * 60 * 1000

export interface Colleague {
  sub: string
  email: string
  name: string
  /** Google profile photo URL, or null when the token has none we trust. */
  picture: string | null
}

export interface Session extends Colleague {
  expiresAt: string
}

/** A refusal whose message is safe to show the Colleague. */
export class SignInRefused extends Error {}

/** A Google profile photo: https on googleusercontent.com, nothing else. Other
 *  Colleagues' browsers load it, so it must not point anywhere a token could. */
export function pictureFrom(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    return url.protocol === "https:" && host.endsWith(".googleusercontent.com") ? url.href : null
  } catch {
    return null
  }
}

export function colleagueFrom(payload: JWTPayload, domains: string[]): Colleague {
  const { sub, email, email_verified: verified, hd, name, picture } = payload
  if (typeof sub !== "string" || typeof email !== "string")
    throw new SignInRefused("Token has no identity")
  if (verified !== true) throw new SignInRefused("Email is not verified")
  if (typeof hd !== "string" || !domains.includes(hd.toLowerCase())) {
    throw new SignInRefused("Domain is not allowed")
  }
  if (!email.toLowerCase().endsWith(`@${hd.toLowerCase()}`)) {
    throw new SignInRefused("Email does not belong to the hosted domain")
  }
  return {
    sub,
    email,
    name: typeof name === "string" && name !== "" ? name : email.split("@")[0],
    picture: pictureFrom(picture),
  }
}

export async function verifyCredential(
  credential: string,
  clientId: string,
  domains: string[],
  keys: JWTVerifyGetKey = GOOGLE_JWKS,
): Promise<Colleague> {
  const { payload } = await jwtVerify(credential, keys, {
    issuer: GOOGLE_ISSUERS,
    audience: clientId,
  })
  return colleagueFrom(payload, domains)
}

export function createSession(
  db: Database,
  colleague: Colleague,
  now = new Date(),
): Session & { id: string } {
  const id = randomUUID()
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * DAY_MS).toISOString()
  db.prepare(
    "INSERT INTO sessions (id, sub, email, name, picture, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, colleague.sub, colleague.email, colleague.name, colleague.picture, expiresAt)
  return { id, ...colleague, expiresAt }
}

export function readSession(
  db: Database,
  id: string | undefined,
  now = new Date(),
): Session | null {
  if (!id) return null
  const row = db
    .prepare("SELECT sub, email, name, picture, expires_at FROM sessions WHERE id = ?")
    .get(id) as
    | { sub: string; email: string; name: string; picture: string | null; expires_at: string }
    | undefined
  if (!row) return null
  if (new Date(row.expires_at).getTime() <= now.getTime()) {
    endSession(db, id)
    return null
  }
  return {
    sub: row.sub,
    email: row.email,
    name: row.name,
    picture: row.picture,
    expiresAt: row.expires_at,
  }
}

export function endSession(db: Database, id: string | undefined): void {
  if (!id) return
  db.prepare("DELETE FROM sessions WHERE id = ?").run(id)
}
