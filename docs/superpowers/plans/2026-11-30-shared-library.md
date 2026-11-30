# Shared Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One image that is the unchanged private app without `GOOGLE_CLIENT_ID`, and a shared Library — Google sign-in limited to `SIGN_IN_DOMAINS`, live co-editing of each Macroplan's TOML through a Yjs text CRDT, presence, Archive, daily snapshots — with it.

**Architecture:** A Node server (`server/`, TypeScript run by Node's type stripping) serves the built SPA, stamps a `<meta name="macroplan-library">` into `index.html` only in shared mode, and in shared mode adds a cookie-session JSON API and a `y-protocols` WebSocket sync loop over `node:sqlite`. The client reads the stamp at boot; a private Library keeps `useMacroplan`, a shared one is lazy-imported from `src/shared/` and offers the same `Library` interface to `App.vue`.

**Tech Stack:** Node ≥22.18 (`node:sqlite`, type stripping), Hono + `@hono/node-server`, `ws`, `jose`, `yjs` + `y-protocols` + `lib0`, `smol-toml` (existing), Vue 3, Vitest (+ happy-dom), pnpm.

**Spec:** [DESIGN.md](../../../DESIGN.md) §2 F13–F24, §3 branches N8/N9/N10, §4b, §5b, §6b, §7b, §8 T15–T22, tensions; [ADR-0007](../../adr/0007-shared-library-with-a-text-crdt.md); [CONTEXT.md](../../../CONTEXT.md) (Library, Colleague, Creator, Archive). burndown-chart (git.apoena.dev/julien/burndown-chart) is **inspiration only**: its `server/auth.ts`, `server/static.ts` and `src/lib/google.ts` shaped this design, and everything needed is restated here. Macroplan never imports, fetches, links to or shares a database, session, cookie, Google client or package with it — write all code fresh in this repo.

## Global Constraints

- Runtime ruling: **Node, not Deno** (Deno is absent from the build container; Node 22 has `node:sqlite`; one runtime and one test runner). Server files are `.ts`, import each other with explicit `.ts` extensions, and use only erasable syntax (no enums, no namespaces, no parameter properties).
- Private mode = `GOOGLE_CLIENT_ID` unset or empty: the server serves `dist/` exactly as before, no meta stamp, no `/api/*` (404), no WebSocket, no database file opened.
- `SIGN_IN_DOMAINS`: comma-separated, trimmed, lower-cased; required non-empty when `GOOGLE_CLIENT_ID` is set (the server refuses to start otherwise). No default.
- Sessions: cookie `macroplan_session`, httpOnly, SameSite=Lax, Secure when the request is https (`x-forwarded-proto`), **fixed 7-day expiry that never slides**.
- Token checks: signature (Google JWKS `https://www.googleapis.com/oauth2/v3/certs`), `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}, `aud` = client id, `exp`, `email_verified === true`, `hd` ∈ domains, email ends with `@<hd>`.
- WebSocket close codes: **4401** session missing/expired, **4404** no such (or archived) plan.
- Message types on the socket: `0` y-protocols sync, `1` awareness, `9` ping/pong (client sends `[9]`, server replies `[9]`).
- Heartbeat: client pings every **2000 ms**; no pong within **2000 ms** → offline.
- Reconnect backoff: 1 s doubling, capped at **30 s**.
- Append every Yjs update to SQLite **before** relaying it. Compact when the last connection on a plan leaves or past **500** pending updates.
- Archive and snapshots kept **30 days**. Only the Creator archives or restores.
- Y.Text name inside each plan's Y.Doc: `"source"`.
- Env vars: `GOOGLE_CLIENT_ID`, `SIGN_IN_DOMAINS`, `MACROPLAN_DB` (default `/data/macroplan.db` in the image), `MACROPLAN_STATIC` (default `dist`), `PORT` (image default **80**, so the existing private Coolify app needs no change).
- UI copy: offline banner `Offline — read-only`; expiry banner `Your session ends soon — sign in again`; unknown plan toast `That Macroplan was archived or never existed.`; non-Creator archive toast `Only its Creator can archive this Macroplan.`; tutorial switcher group `Tutorial`.
- Vocabulary from CONTEXT.md in code, copy and tests: Library, Colleague, Creator, Archive (never delete/owner/user).
- Commits: Conventional Commits, imperative, no trailers of any kind.

## Review Focus

1. **A session that expires while a socket is open** — the socket must close with 4401 at expiry, not stay live (Task 4, `closes a socket when its session expires`).
2. **Two Colleagues typing at the same spot** — both texts survive and every copy converges (Task 7, `three docs converge under random interleaved edits`).
3. **A remote edit before the caret while text is selected** — the selection keeps covering the same characters (Task 7, `keeps a selection over the same characters`).
4. **Opening `/<id>` of an archived plan** — the app opens another plan and says so, never a blank editor (Task 9, `falls back with a toast for an archived id`).
5. **A crash between append and relay** — the update is in the database after restart (Task 4, `an update survives a restart`).

---

## File Structure

```
server/
  db.ts            openDatabase, schema
  auth.ts          token verification, fixed sessions
  static.ts        serveDist + meta stamp
  app.ts           Hono app: healthz, auth, plans, archive
  plans.ts         plan store: create/list/archive/restore, Y.Doc load/append/compact, snapshots
  sync.ts          WebSocket sync loop (attachSync)
  maintenance.ts   daily snapshot + purge
  restore.ts       operator CLI: restore a plan from a snapshot
  main.ts          env → server
src/library/
  types.ts         Library interface, LIBRARY_KEY
  mode.ts          readLibraryMode
  derive.ts        useDerivedPlan (shared by both Libraries)
src/shared/        (lazy chunk — never imported statically from main code)
  binding.ts       textarea ↔ Y.Text
  provider.ts      WebSocket client: sync, awareness, ping, backoff
  sharedLibrary.ts createSharedLibrary → Library
  google.ts        Google Identity Services loader
  presence.ts      blockAt, usePresence
  SignInPanel.vue
scripts/check-private-bundle.mjs
tsconfig.server.json
docs/operations.md
```

---

### Task 1: Server database, token checks and fixed sessions

**Files:**

- Create: `server/db.ts`, `server/auth.ts`, `server/auth.test.ts`, `tsconfig.server.json`
- Modify: `tsconfig.json` (add reference), `package.json` (deps `jose`, `hono`, `@hono/node-server`, `ws`, `@types/ws`, `yjs`, `y-protocols`, `lib0`)

**Interfaces:**

- Produces:
  - `export type Database = DatabaseSync` and `export function openDatabase(path: string): Database` — WAL, foreign keys on, creates directories for file paths, accepts `":memory:"`. Schema: `sessions(id TEXT PK, sub, email, name, expires_at TEXT)`, `plans(id TEXT PK, title TEXT, creator_sub, creator_email, created_at TEXT, archived_at TEXT NULL, state BLOB NULL, toml TEXT NOT NULL DEFAULT '')`, `updates(seq INTEGER PK AUTOINCREMENT, plan_id TEXT REFERENCES plans(id) ON DELETE CASCADE, bytes BLOB)`, `snapshots(plan_id TEXT REFERENCES plans(id) ON DELETE CASCADE, day TEXT, toml TEXT, PRIMARY KEY(plan_id, day))`.
  - `SESSION_DAYS = 7`, `SESSION_COOKIE = "macroplan_session"`
  - `interface Colleague { sub: string; email: string; name: string }`, `interface Session extends Colleague { expiresAt: string }`
  - `colleagueFrom(payload: JWTPayload, domains: string[]): Colleague` (name = `payload.name` if string, else the email's local part)
  - `verifyCredential(credential: string, clientId: string, domains: string[], keys: JWTVerifyGetKey = GOOGLE_JWKS): Promise<Colleague>`
  - `createSession(db, colleague, now = new Date()): Session & { id: string }`
  - `readSession(db, id: string | undefined, now = new Date()): Session | null` — never extends `expires_at`; deletes and returns null when expired.
  - `endSession(db, id: string | undefined): void`

- [ ] **Step 1: Write the failing tests** (`server/auth.test.ts`, Vitest, node environment; sign test tokens with `jose`'s `generateKeyPair("RS256")` + `SignJWT`, verify with `createLocalJWKSet`)

```ts
it("admits a verified address from an allowed domain")
it("refuses an unverified email") // email_verified: false
it("refuses a personal account without hd")
it("refuses a domain outside the list") // hd: "theodo.com", domains ["sezane.com"]
it("refuses an email whose domain differs from hd")
it("refuses a token for another audience")
it("refuses a token from another issuer")
it("refuses an expired token")
it("opens a session that lasts exactly 7 days") // expiresAt === now + 7d ISO
it("never slides a session's expiry on read") // read at day 3 → same expiresAt
it("expires a session after 7 days") // read at day 7 + 1s → null, row deleted
it("ends a session")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run server/auth.test.ts` → FAIL, modules missing.
- [ ] **Step 3: Implement** `server/db.ts` (`DatabaseSync` from `node:sqlite`, `mkdirSync` from `node:fs`) and `server/auth.ts` (written fresh, modelled on burndown-chart's: fixed expiry, `name` added). `tsconfig.server.json`: `include: ["server/**/*.ts"]`, `types: ["node"]`, `module: "nodenext"`, `allowImportingTsExtensions`, `noEmit`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, strict; reference it from `tsconfig.json` so `vue-tsc -b` checks it.
- [ ] **Step 4: Run to verify they pass** — same command → PASS; `pnpm build` passes.
- [ ] **Step 5: Commit** — `feat(server): verify Google sign-in and keep fixed 7-day sessions`

---

### Task 2: Server app — static serving, mode stamp, auth routes, image

**Files:**

- Create: `server/static.ts`, `server/app.ts`, `server/main.ts`, `server/app.test.ts`
- Modify: `Dockerfile`, `package.json` (script `"server": "node server/main.ts"`), delete `nginx.conf`, `.dockerignore` if it excludes `server/`

**Interfaces:**

- Consumes: Task 1.
- Produces:
  - `interface Config { clientId: string; domains: string[]; staticRoot: string; verify?: typeof verifyCredential }`
  - `libraryMeta(config: Config): string | null` → `null` when `clientId === ""`, else `<meta name="macroplan-library" content="…">` whose content is the HTML-attribute-escaped JSON `{"clientId":…,"domains":[…]}`.
  - `serveDist(root: string, stamp: string | null)` — Hono handler: files under root with content types for `.css .html .ico .js .json .png .svg .webmanifest .woff2 .txt` (else `application/octet-stream`) and caching (`/assets/*` immutable for a year, everything else `no-cache`); any other path → `index.html` with `stamp` inserted just before `</head>`; path traversal outside root → `index.html`.
  - `createApp(db: Database | null, config: Config): Hono` — `GET /healthz` → `{ok:true}`; when `db === null` every `/api/*` → 404. Otherwise: `POST /api/auth/google {credential}` → verify (`config.verify ?? verifyCredential`), set cookie (`maxAge` = 7 days), `200 {email, name, expiresAt}`; 403 `{error}` on refusal; `POST /api/auth/signout` → 204; `GET /api/me` → `{email, name, expiresAt}` or 401. A `signedIn` middleware for `/api/plans*` and `/api/archive*` (used from Task 3).
  - `server/main.ts`: reads env per Global Constraints; private mode opens no database; listens on `PORT` binding `::` (dual-stack — Coolify's BusyBox `wget` healthcheck resolves `localhost` to `::1`); returns the `http.Server` so Task 4 can attach the WebSocket.

- [ ] **Step 1: Write the failing tests** (`server/app.test.ts`, using `app.request()`; a temp `dist` dir with `index.html` `<html><head></head><body></body></html>` and `assets/a.js`)

```ts
it("serves the app without a stamp in private mode")
it("answers 404 on every /api route in private mode")
it("stamps the mode into index.html in shared mode") // content JSON parses to {clientId, domains}
it("escapes the stamp's attribute") // clientId containing a quote cannot break out
it("falls back to index.html for deep links like /abc-123")
it("caches hashed assets for a year and the shell never")
it("refuses a path outside the static root")
it("signs a Colleague in and sets a 7-day httpOnly cookie") // stubbed verify
it("refuses sign-in with 403 when verification throws")
it("reports the signed-in Colleague on /api/me and 401 without a cookie")
it("signs out")
it("reports healthy")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run server/app.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `Dockerfile`: keep the build stage; runtime stage `node:22-alpine`, `WORKDIR /app`, copy `package.json pnpm-lock.yaml`, `corepack enable && pnpm install --prod --frozen-lockfile`, copy `server/` and `--from=build /app/dist ./dist`, `ENV MACROPLAN_STATIC=/app/dist MACROPLAN_DB=/data/macroplan.db PORT=80`, `EXPOSE 80`, `CMD ["node", "server/main.ts"]`. Move `jose`, `hono`, `@hono/node-server`, `ws`, `yjs`, `y-protocols`, `lib0`, `smol-toml` to `dependencies` (smol-toml already is).
- [ ] **Step 4: Run to verify** — focused tests PASS; then `pnpm build && node server/main.ts &` with `PORT=8123 MACROPLAN_STATIC=dist`, `curl -s localhost:8123/ | grep -c macroplan-library` → `0`, `curl -s -o /dev/null -w '%{http_code}' localhost:8123/api/me` → `404`, `curl -s localhost:8123/healthz` → `{"ok":true}`; stop the server.
- [ ] **Step 5: Commit** — `feat(server): serve the app from Node and stamp the shared mode`

---

### Task 3: Plan store and plan routes

**Files:**

- Create: `server/plans.ts`, `server/plans.test.ts`
- Modify: `server/app.ts`, `server/app.test.ts`

**Interfaces:**

- Consumes: Tasks 1–2.
- Produces (`server/plans.ts`):
  - `ARCHIVE_DAYS = 30`, `SNAPSHOT_DAYS = 30`, `COMPACT_AT = 500`
  - `interface PlanSummary { id: string; title: string; creatorEmail: string; mine: boolean }`
  - `planTitle(source: string): string` — `title` from `smol-toml` when the source parses, else the first `title = "…"` line, else `"Untitled"`.
  - `createPlan(db, colleague: Colleague, source: string, now = new Date()): PlanSummary` — id `crypto.randomUUID()`; state = a Y.Doc whose `"source"` Y.Text holds `source`.
  - `listPlans(db, sub: string): PlanSummary[]` — not archived, oldest first.
  - `archivePlan(db, id, sub, now = new Date()): "ok" | "not-found" | "forbidden"`; `restorePlan(db, id, sub): "ok" | "not-found" | "forbidden"`
  - `listArchive(db, sub, now = new Date()): (PlanSummary & { archivedAt: string })[]` — the Colleague's own, archived within 30 days, newest first.
  - `loadDoc(db, id): Y.Doc | null` — null when missing or archived; applies `state` then every pending update in `seq` order.
  - `appendUpdate(db, id, update: Uint8Array): number` — returns the pending count.
  - `compact(db, id, doc: Y.Doc): void` — one transaction: `state = encodeStateAsUpdate(doc)`, `toml` = the text, `title = planTitle(toml)`, delete pending updates.
- Routes (behind `signedIn`): `GET /api/plans` → `PlanSummary[]`; `POST /api/plans {source: string}` → 201 `PlanSummary` (400 when `source` isn't a string); `POST /api/plans/:id/archive`, `POST /api/plans/:id/restore` → 204 / 403 / 404; `GET /api/archive` → `listArchive`.

- [ ] **Step 1: Write the failing tests**

```ts
// plans.test.ts
it("creates a plan whose doc holds the source")
it("reads the title from the TOML, a broken TOML's title line, or Untitled")
it("lists plans oldest first with mine set for the Creator only")
it("lets only the Creator archive and restore")
it("hides an archived plan from the list and from loadDoc")
it("lists the Creator's archive for 30 days only")
it("loads state plus pending updates in order")
it("compacts updates into state and toml in one go")
// app.test.ts
it("refuses every plan route without a session")
it("creates, lists, archives and restores over HTTP")
it("answers 403 when a non-Creator archives")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run server/plans.test.ts server/app.test.ts` → FAIL.
- [ ] **Step 3: Implement** per the interfaces.
- [ ] **Step 4: Run to verify they pass** — same command → PASS.
- [ ] **Step 5: Commit** — `feat(server): store shared plans with a Creator-only Archive`

---

### Task 4: WebSocket sync loop

**Files:**

- Create: `server/sync.ts`, `server/sync.test.ts`
- Modify: `server/main.ts`

**Interfaces:**

- Consumes: Tasks 1–3 (`readSession`, `loadDoc`, `appendUpdate`, `compact`, `COMPACT_AT`).
- Produces: `attachSync(server: http.Server, db: Database, opts?: { now?: () => Date }): { close(): void }` — handles `upgrade` on `/ws/<id>` only (others destroyed). On connect: session from the `macroplan_session` cookie (none/expired → close 4401), `loadDoc` (null → close 4404); one room per plan `{ doc, awareness, conns }`; send sync step 1 and the current awareness. Incoming `0`: `readSyncMessage` with the connection as transaction origin; the room's `doc.on("update")` **appends then** broadcasts to every other connection, and compacts once `appendUpdate` returns ≥ `COMPACT_AT`. Incoming `1`: apply and relay awareness. Incoming `[9]`: reply `[9]`. A timer closes each socket with 4401 at its session's `expiresAt`. When a connection leaves, its awareness states are removed; when the last leaves, `compact` and drop the room. Wired in `main.ts` only in shared mode.

- [ ] **Step 1: Write the failing tests** (real server on port 0; clients with `ws` + `y-protocols`)

```ts
it("closes 4401 without a session")
it("closes 4404 for an unknown or archived plan")
it("syncs an existing plan's text to a new client")
it("relays an edit from one client to another")
it("an update survives a restart") // edit, close server abruptly without leave, reopen DB, loadDoc has it
it("compacts when the last client leaves") // plans.toml holds the new text, updates empty
it("answers a ping with a pong")
it("relays awareness and clears it when a client leaves")
it("closes a socket when its session expires") // opts.now + fake timers, or a session expiring in 50 ms
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run server/sync.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `ws`'s `WebSocketServer({ noServer: true })`, `y-protocols/sync`, `y-protocols/awareness`, `lib0/encoding|decoding`.
- [ ] **Step 4: Run to verify they pass** — same → PASS.
- [ ] **Step 5: Commit** — `feat(server): sync each plan's text over a WebSocket`

---

### Task 5: Daily snapshots, purge and restore

**Files:**

- Create: `server/maintenance.ts`, `server/maintenance.test.ts`, `server/restore.ts`, `docs/operations.md`
- Modify: `server/main.ts`, `server/plans.ts`

**Interfaces:**

- Consumes: Task 3.
- Produces:
  - `runMaintenance(db, now = new Date()): void` — upsert `snapshots(plan_id, day = now's UTC yyyy-mm-dd, toml)` for every plan not archived; delete snapshots older than 30 days; delete plans archived more than 30 days ago (cascade); delete expired sessions. `main.ts` runs it at start and hourly in shared mode.
  - `restoreFromSnapshot(db, id: string, day: string): "ok" | "no-snapshot"` (in `plans.ts`) — replaces `state` with a fresh doc holding that day's TOML, clears pending updates, clears `archived_at`, sets `toml`/`title`.
  - `server/restore.ts` CLI: `node server/restore.ts <plan-id> <yyyy-mm-dd>` using `MACROPLAN_DB`; prints `restored` or `no snapshot`, exit 1 on the latter.
  - `docs/operations.md`: where the data lives (`/data/macroplan.db` volume), how to list snapshots (`sqlite3` query), how to restore (stop nobody: a restore while Colleagues are connected is overwritten by their next compaction — so ask them to close the plan, or restart the app first), how to archive a departed Creator's plan (`UPDATE plans SET archived_at = …`).

- [ ] **Step 1: Write the failing tests**

```ts
it("snapshots every live plan once per day")
it("drops snapshots and archived plans after 30 days")
it("drops expired sessions")
it("restores a plan from a snapshot and un-archives it")
it("reports a missing snapshot")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run server/maintenance.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass** — same → PASS.
- [ ] **Step 5: Commit** — `feat(server): snapshot plans daily and restore them from the CLI`

---

### Task 6: The Library seam and the mode switch

**Files:**

- Create: `src/library/types.ts`, `src/library/mode.ts`, `src/library/mode.test.ts`, `src/library/derive.ts`, `scripts/check-private-bundle.mjs`
- Modify: `src/composables/useMacroplan.ts` (use `derive.ts`, satisfy `Library`), `src/main.ts`, `src/App.vue`, `package.json` (script `"check:bundle": "node scripts/check-private-bundle.mjs"`), `src/vite-env.d.ts` or equivalent for `VITE_LIBRARY`

**Interfaces:**

- Produces:
  - `src/library/types.ts`:
    ```ts
    export interface PlanEntry {
      id: string
      name: string
      group?: "Tutorial"
    }
    export interface SharedState {
      status: Ref<"connecting" | "live" | "offline" | "signed-out" | "gone">
      me: Ref<{ email: string; name: string; expiresAt: string } | null>
      canArchive: (id: string) => boolean
      archiveList: ComputedRef<{ id: string; name: string }[]>
      restore: (id: string) => Promise<void>
      signIn: (credential: string) => Promise<void>
      signOut: () => Promise<void>
      undo: () => void
      redo: () => void
      presence?: unknown // typed in Task 10
    }
    export interface Library {
      source: WritableComputedRef<string>
      plan: ComputedRef<Plan | null>
      error: ComputedRef<string | null>
      hints: ComputedRef<string[]>
      versionHint: ComputedRef<string | null>
      expanded: ComputedRef<ReadonlySet<string>>
      toggleExpanded(id: string): void
      setExpanded(ids: string[]): void
      plans: ComputedRef<PlanEntry[]>
      activeId: ComputedRef<string>
      selectPlan(id: string): void
      newPlan(): void
      startTutorial(today?: Date | string): void
      archivePlan(id: string): Promise<string | null>
      archived: ComputedRef<{ id: string; name: string } | null>
      restorePlan(): void
      shared?: SharedState
    }
    export const LIBRARY_KEY: InjectionKey<Library>
    ```
    (Match the existing `useMacroplan` return types exactly where they already exist; only `archivePlan` becomes async and `plans` gains `group`.)
  - `src/library/mode.ts`: `type LibraryMode = { kind: "private" } | { kind: "shared"; clientId: string; domains: string[] }`; `readLibraryMode(doc: Document = document, env = import.meta.env): LibraryMode` — the meta's JSON content wins; else `env.VITE_LIBRARY === "shared"` with `VITE_GOOGLE_CLIENT_ID` and `VITE_SIGN_IN_DOMAINS`; malformed content → private.
  - `src/library/derive.ts`: `useDerivedPlan(source: Ref<string>)` → `{ plan, error, hints, versionHint }`, the existing parse/build/last-good logic moved out of `useMacroplan` unchanged.
  - `src/main.ts`: read the mode; private → mount as today; shared → `const { createSharedLibrary } = await import("./shared/sharedLibrary")` then `app.provide(LIBRARY_KEY, await createSharedLibrary(mode))`. Until Task 9 lands, create `src/shared/sharedLibrary.ts` exporting `createSharedLibrary` that throws `"shared Library not built yet"` and a `SHARED_CHUNK_MARKER = "macroplan-shared-chunk"` constant it references at runtime.
  - `App.vue`: `const library = inject(LIBRARY_KEY, null) ?? useMacroplan()`; await `archivePlan`.
  - `scripts/check-private-bundle.mjs`: after `pnpm build`, walk the JS files statically reachable from `dist/index.html` (follow `from"./x.js"` / `import"./x.js"`, ignore `import("…")`), fail if any contains `macroplan-shared-chunk` or `Yjs was already imported`; print the reachable byte total.

- [ ] **Step 1: Write the failing tests**

```ts
it("reads a shared mode from the meta")
it("falls back to private without a meta")
it("treats a malformed meta as private")
it("honours VITE_LIBRARY=shared in dev")
```

Plus: existing `useMacroplan`/`App` tests keep passing after the refactor (archive tests await).

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run src/library/mode.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify** — `pnpm test && pnpm build && pnpm check:bundle` → all pass, the script prints `private bundle clean`.
- [ ] **Step 5: Commit** — `feat(library): choose the Library from the stamped mode`

---

### Task 7: Textarea ↔ Y.Text binding

**Files:**

- Create: `src/shared/binding.ts`, `src/shared/binding.test.ts`
- Modify: `src/components/PlanEditor.vue` (+ test)

**Interfaces:**

- Produces:
  - `diffToChange(prev: string, next: string): { index: number; remove: number; insert: string } | null` — one common-prefix/suffix span.
  - `transformIndex(index: number, delta: Y.YTextEvent["delta"]): number` — a remote insert **at** the index leaves it before the insertion.
  - `createTextBinding(ytext: Y.Text, opts: { textarea: () => HTMLTextAreaElement | undefined; schedule?: (cb: () => void) => void }): { source: Ref<string>; setLocal(next: string): void; undo(): void; redo(): void; destroy(): void }` — local writes use origin `LOCAL` (exported symbol); remote events are batched with `schedule` (default `requestAnimationFrame`) into one `source` write; the textarea's selection is transformed through every batched delta and restored after the DOM update (`nextTick`); `Y.UndoManager` tracks `LOCAL` only.
  - `PlanEditor.vue`: props `readonly?: boolean` (sets the textarea's `readonly`), `history?: "native" | "custom"` (default native); in custom, ⌘/Ctrl+Z emits `undo`, ⇧⌘Z / Ctrl+Y emits `redo`, both `preventDefault`; `defineExpose({ textarea })` (keep existing exposes).

- [ ] **Step 1: Write the failing tests**

```ts
it("finds the single changed span") // typing, deleting, pasting over a selection, completion insert
it("writes a local edit as one change")
it("three docs converge under random interleaved edits") // seeded PRNG, 200 rounds, sync through updates
it("keeps the caret on the same character under a remote insert before it")
it("keeps the caret before a remote insert at the caret")
it("keeps a selection over the same characters")
it("collapses the caret into a remote deletion that spans it")
it("batches remote edits into one source write per frame")
it("undoes only local edits")
// PlanEditor.test.ts
it("is readonly when asked")
it("emits undo and redo in custom history")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run src/shared/binding.test.ts src/components/PlanEditor.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass** — same → PASS.
- [ ] **Step 5: Commit** — `feat(shared): bind the source textarea to a Yjs text`

---

### Task 8: Sync provider (client)

**Files:**

- Create: `src/shared/provider.ts`, `src/shared/provider.test.ts`

**Interfaces:**

- Consumes: Task 4's protocol (types 0/1/9, close codes).
- Produces: `connectPlan(planId: string, doc: Y.Doc, awareness: Awareness, opts?: { url?: (id: string) => string; WebSocketImpl?: typeof WebSocket; pingMs?: number; backoff?: (attempt: number) => number }): { status: Ref<"connecting" | "live" | "offline" | "signed-out" | "gone">; destroy(): void }` — default url `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${id}`; on open send sync step 1 + local awareness; `live` once sync step 2 arrives; forwards local doc updates (origin ≠ provider) and local awareness changes; pings every `pingMs` (2000) and goes `offline` + closes when a pong is missing for `pingMs`; reconnects with `min(1000·2^attempt, 30000)`; close 4401 → `signed-out`, 4404 → `gone`, neither reconnects; `destroy()` stops timers and closes.

- [ ] **Step 1: Write the failing tests** (against the real Task 4 server, started in-process with a session seeded through `createSession`; `ws` as `WebSocketImpl`, passing the cookie)

```ts
it("goes live and receives the plan's text")
it("sends local edits that another client receives")
it("goes offline when pongs stop and reconnects with backoff") // a fake server that stops answering pings
it("stops on 4401 as signed-out and on 4404 as gone")
it("caps backoff at 30 s")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run src/shared/provider.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify they pass** — same → PASS.
- [ ] **Step 5: Commit** — `feat(shared): connect a plan's doc to the sync server`

---

### Task 9: The shared Library in the app

**Files:**

- Create: `src/shared/google.ts`, `src/shared/SignInPanel.vue`, `src/shared/sharedLibrary.test.ts`
- Modify: `src/shared/sharedLibrary.ts`, `src/App.vue` (+ `App.test.ts`), `src/components/PlanSwitcher.vue` (+ test)

**Interfaces:**

- Consumes: Tasks 6–8, server routes from Tasks 2–3.
- Produces: `createSharedLibrary(mode, deps?: { fetch?: typeof fetch; connect?: typeof connectPlan; location?: Location; history?: History; storage?: Storage }): Promise<Library>` with `shared` set:
  - Boot: `GET /api/me`; 401 → `status = "signed-out"`, empty plans. Signed in → `GET /api/plans`; if empty, `POST /api/plans {source: SAMPLE_PLAN}` (the Library always holds one Macroplan). Active plan: the id in `location.pathname` (`/<id>`) if listed; else, if a path id was given, the last-opened one (`storage` key `macroplan:shared:last`) or the first, plus the toast `That Macroplan was archived or never existed.` (exposed as `shared.notice: Ref<string | null>` — add it to `SharedState`); else last-opened or first.
  - `selectPlan`: tear down the previous doc/binding/connection; new `Y.Doc`, `createTextBinding`, `connectPlan`; `history.replaceState` to `/<id>` keeping `location.search`; store last-opened.
  - `source` = the binding's `source`, setter → `setLocal`. Derivations via `useDerivedPlan`.
  - `newPlan` → `POST /api/plans {source: ""}` then select. Import of a `.toml` goes through the same path with its text (find the existing import entry point in `App.vue` and route it through a `library.importPlan?(source)` if one is needed — add it to `Library` as optional).
  - `startTutorial` → lessons as in-memory plans with ids `tutorial:<n>`, `group: "Tutorial"`, plain refs (no server, no URL change, gone on reload).
  - `archivePlan(id)` → `POST …/archive`; 403 → reject with `Only its Creator can archive this Macroplan.`; ok → refresh lists, select another, resolve `null`. `archived` = newest of `GET /api/archive`; `restorePlan()` restores it; `archiveList` + `restore(id)` for the rest.
  - Fold state in `storage` under `macroplan:shared:expanded:<id>`.
  - `signIn(credential)` → `POST /api/auth/google` then boot; `signOut` → `POST /api/auth/signout`, `google.ts`'s `forgetGoogleSession()`, status `signed-out`.
  - `src/shared/google.ts`: load `https://accounts.google.com/gsi/client` once; `renderSignInButton(parent, clientId, domain, onCredential)` (pass the first domain as `hd`); `forgetGoogleSession()`.
  - `App.vue` (shared only, all `v-if="library.shared"`): `SignInPanel` overlay when `signed-out`; banner `Offline — read-only` when `offline`/`connecting` after first live; `PlanEditor` gets `readonly` (not live) and `history="custom"` wired to `shared.undo/redo`; banner `Your session ends soon — sign in again` (with the sign-in button) from 1 h before `me.expiresAt`; Archive command shown only when `canArchive(activeId)`; palette `Restore "<name>"` per `archiveList` entry; the `notice` toast; on `gone` select another plan with the notice.
  - `PlanSwitcher.vue`: entries with `group` render under a heading with that name, after the others.

- [ ] **Step 1: Write the failing tests** (`sharedLibrary.test.ts` with a fake `fetch` and a fake `connect`; App tests with a stub Library provided through `LIBRARY_KEY`)

```ts
it("is signed-out when /api/me answers 401")
it("seeds the sample when the shared Library is empty")
it("opens the plan named in the path")
it("falls back with a toast for an archived id")
it("writes /<id> on switch and keeps ?view")
it("keeps tutorial lessons in the tab")
it("rejects archive by a non-Creator with the Creator message")
it("keeps fold state per plan in storage")
// App.test.ts
it("shows the sign-in panel when signed out")
it("shows Offline — read-only and makes the editor readonly")
it("hides Archive when the Colleague is not the Creator")
it("warns an hour before the session ends")
// PlanSwitcher.test.ts
it("groups tutorial lessons under Tutorial")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run src/shared/sharedLibrary.test.ts src/App.test.ts src/components/PlanSwitcher.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify** — `pnpm test && pnpm build && pnpm check:bundle` → pass. Then an end-to-end smoke: `GOOGLE_CLIENT_ID=test SIGN_IN_DOMAINS=sezane.com MACROPLAN_DB=/tmp/mp.db PORT=8124 node server/main.ts &`; `curl -s localhost:8124/ | grep -c macroplan-library` → `1`; `curl -s -o /dev/null -w '%{http_code}' localhost:8124/api/plans` → `401`; stop it.
- [ ] **Step 5: Commit** — `feat(shared): open, switch and archive shared Macroplans in the app`

---

### Task 10: Presence

**Files:**

- Create: `src/shared/presence.ts`, `src/shared/presence.test.ts`
- Modify: `src/shared/sharedLibrary.ts`, `src/library/types.ts`, `src/components/PlanHeader.vue`, `src/components/MacroplanGrid.vue` (+ tests), `src/App.vue`

**Interfaces:**

- Produces:
  - `blockAt(source: string, line: number): string | null` — the row id of the `[[feature]]` (`name`) or `[[step]]` (`feature › name`, with the `›` separator the model uses for Step ids; a nested Step's id per `src/model/plan.ts`) block containing 0-based `line`; null outside any block or in `[[milestone]]`/`[[break]]`/the preamble.
  - Awareness local state: `{ user: { name: string; email: string; color: string }, block: string | null }`; color from a fixed 8-colour palette by hash of email.
  - `usePresence(awareness: Awareness): { people: ComputedRef<Person[]>; byRow: ComputedRef<Map<string, Person[]>>; clash: ComputedRef<Person | null> }` with `Person = { clientId: number; name: string; email: string; color: string; block: string | null }`; `people` excludes the local client; `clash` = another Colleague in the local block.
  - `SharedState.presence: ReturnType<typeof usePresence>`; the shared Library updates `block` on caret moves (selectionchange on the textarea, throttled to one update per 250 ms).
  - `PlanHeader.vue`: optional prop `people?: Person[]` → initials avatars with `title` = name.
  - `MacroplanGrid.vue`: optional prop `presence?: Map<string, Person[]>` → a name chip (first name, background = color, AA contrast text) in the row's name cell.
  - `App.vue`: pass both; a warning `<name> is also editing <block>` while `clash`.

- [ ] **Step 1: Write the failing tests**

```ts
it("finds the Feature block around a line")
it("finds a Step block as Feature › Step")
it("returns null in the preamble, a milestone or a break")
it("lists other Colleagues and maps them to rows")
it("reports a clash when another Colleague is in my block")
// component tests
it("shows avatars of the Colleagues in the plan")
it("shows a name chip on the row a Colleague is editing")
```

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run src/shared/presence.test.ts src/components/PlanHeader.test.ts src/components/MacroplanGrid.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Verify** — `pnpm test && pnpm build && pnpm check:bundle` → pass.
- [ ] **Step 5: Commit** — `feat(shared): show who is in which Feature`

---

### Task 11: Documentation

**Files:**

- Modify: `docs/adr/0007-shared-library-with-a-text-crdt.md`, `DESIGN.md`, `README.md`

- [ ] **Step 1:** ADR-0007: replace "Deno + Hono + `node:sqlite`" with "Node + Hono + `node:sqlite`" and add one sentence: Node, not Deno — one runtime for build, tests and server, and Node 22 ships `node:sqlite`. DESIGN.md: same substitution in C8, F13's How, §8 T-rows mentioning Deno; `server/static.ts` instead of burndown's; nothing else.
- [ ] **Step 2:** README: replace "Static SPA, no backend." in How it works with one line on the two modes; add a `## Deploy` section — the env-var table from Global Constraints (with defaults), the `/data` volume, the Google OAuth client (External consent screen, `openid email profile`, the deployed origin as an authorised JavaScript origin), `pnpm server`, `pnpm check:bundle`, and a link to `docs/operations.md`; link `docs/operations.md` in the documentation table.
- [ ] **Step 3: Verify** — `pnpm fmt:check` clean except the pre-existing fixture; links resolve (`ls` each linked path).
- [ ] **Step 4: Commit** — `docs: describe the shared Library deployment`
