import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose"
import type { JWTPayload } from "jose"
import { beforeAll, describe, expect, it } from "vitest"
import {
  createSession,
  endSession,
  pictureFrom,
  readSession,
  SESSION_DAYS,
  verifyCredential,
} from "./auth.ts"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { openDatabase } from "./db.ts"

const CLIENT_ID = "client-123.apps.googleusercontent.com"
const DOMAINS = ["sezane.com"]
const DAY = 24 * 60 * 60 * 1000

let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]
let keys: ReturnType<typeof createLocalJWKSet>

beforeAll(async () => {
  const pair = await generateKeyPair("RS256")
  privateKey = pair.privateKey
  const jwk = { ...(await exportJWK(pair.publicKey)), alg: "RS256", use: "sig" }
  keys = createLocalJWKSet({ keys: [jwk] })
})

interface Options {
  claims?: JWTPayload
  issuer?: string
  audience?: string
  expiration?: string | number
}

function sign({ claims = {}, issuer, audience, expiration }: Options = {}) {
  return new SignJWT({
    email: "ada@sezane.com",
    email_verified: true,
    hd: "sezane.com",
    name: "Ada Lovelace",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256" })
    .setSubject("sub-1")
    .setIssuer(issuer ?? "https://accounts.google.com")
    .setAudience(audience ?? CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime(expiration ?? "1h")
    .sign(privateKey)
}

describe("verifyCredential", () => {
  it("admits a verified address from an allowed domain", async () => {
    const colleague = await verifyCredential(await sign(), CLIENT_ID, DOMAINS, keys)
    expect(colleague).toEqual({
      sub: "sub-1",
      email: "ada@sezane.com",
      name: "Ada Lovelace",
      picture: null,
    })
  })

  it("keeps a Google profile photo", async () => {
    const picture = "https://lh3.googleusercontent.com/a/ACg8oc=s96-c"
    const token = await sign({ claims: { picture } })
    const colleague = await verifyCredential(token, CLIENT_ID, DOMAINS, keys)
    expect(colleague.picture).toBe(picture)
  })

  it("falls back to the email's local part when the token has no name", async () => {
    const token = await sign({ claims: { name: undefined } })
    const colleague = await verifyCredential(token, CLIENT_ID, DOMAINS, keys)
    expect(colleague.name).toBe("ada")
  })

  it("refuses an unverified email", async () => {
    const token = await sign({ claims: { email_verified: false } })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses a personal account without hd", async () => {
    const token = await sign({ claims: { hd: undefined, email: "ada@gmail.com" } })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses a domain outside the list", async () => {
    const token = await sign({ claims: { hd: "theodo.com", email: "ada@theodo.com" } })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses an email whose domain differs from hd", async () => {
    const token = await sign({ claims: { email: "ada@theodo.com" } })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses a token for another audience", async () => {
    const token = await sign({ audience: "other-client" })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses a token from another issuer", async () => {
    const token = await sign({ issuer: "https://evil.example.com" })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })

  it("refuses an expired token", async () => {
    const token = await sign({ expiration: Math.floor(Date.now() / 1000) - 60 })
    await expect(verifyCredential(token, CLIENT_ID, DOMAINS, keys)).rejects.toThrow()
  })
})

describe("pictureFrom", () => {
  it("trusts only an https URL on googleusercontent.com", () => {
    expect(pictureFrom("https://lh3.googleusercontent.com/a/x=s96-c")).toBe(
      "https://lh3.googleusercontent.com/a/x=s96-c",
    )
    expect(pictureFrom("http://lh3.googleusercontent.com/a/x")).toBeNull()
    expect(pictureFrom("https://evil.example.com/a.png")).toBeNull()
    expect(pictureFrom("https://googleusercontent.com.evil.example/a.png")).toBeNull()
    expect(pictureFrom("javascript:alert(1)")).toBeNull()
    expect(pictureFrom(42)).toBeNull()
    expect(pictureFrom(undefined)).toBeNull()
  })
})

describe("database", () => {
  it("adds the picture column to a sessions table made before it", () => {
    const dir = mkdtempSync(join(tmpdir(), "macroplan-"))
    const path = join(dir, "old.db")
    const old = new DatabaseSync(path)
    old.exec(
      "CREATE TABLE sessions (id TEXT PRIMARY KEY, sub TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, expires_at TEXT NOT NULL)",
    )
    old.exec(
      "INSERT INTO sessions VALUES ('old', 's', 'ada@sezane.com', 'Ada', '2999-01-01T00:00:00.000Z')",
    )
    old.close()
    const db = openDatabase(path)
    expect(readSession(db, "old")).toMatchObject({ name: "Ada", picture: null })
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe("sessions", () => {
  const colleague = { sub: "sub-1", email: "ada@sezane.com", name: "Ada Lovelace", picture: null }
  const start = new Date("2026-11-30T09:00:00.000Z")

  it("opens a session that lasts exactly 7 days", () => {
    const db = openDatabase(":memory:")
    const session = createSession(db, colleague, start)
    expect(SESSION_DAYS).toBe(7)
    expect(session.expiresAt).toBe(new Date(start.getTime() + 7 * DAY).toISOString())
    expect(readSession(db, session.id, start)).toEqual({
      ...colleague,
      expiresAt: session.expiresAt,
    })
  })

  it("never slides a session's expiry on read", () => {
    const db = openDatabase(":memory:")
    const session = createSession(db, colleague, start)
    const read = readSession(db, session.id, new Date(start.getTime() + 3 * DAY))
    expect(read?.expiresAt).toBe(session.expiresAt)
    const again = readSession(db, session.id, new Date(start.getTime() + 6 * DAY))
    expect(again?.expiresAt).toBe(session.expiresAt)
  })

  it("expires a session after 7 days", () => {
    const db = openDatabase(":memory:")
    const session = createSession(db, colleague, start)
    const late = new Date(start.getTime() + 7 * DAY + 1000)
    expect(readSession(db, session.id, late)).toBeNull()
    expect(db.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 0 })
  })

  it("ends a session", () => {
    const db = openDatabase(":memory:")
    const session = createSession(db, colleague, start)
    endSession(db, session.id)
    expect(readSession(db, session.id, start)).toBeNull()
    expect(readSession(db, undefined, start)).toBeNull()
  })
})
