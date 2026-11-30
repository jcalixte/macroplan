# Shared Library Upkeep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep features cheap to add on top of the shared Library: move shared-mode chrome out of `App.vue`, make old tabs reload after a deploy instead of mis-reading a newer format, and let `pnpm dev` run the shared mode.

**Architecture:** A lazily loaded `src/shared/SharedChrome.vue` owns every shared-only banner and the sign-in overlay; `App.vue` keeps one `<SharedChrome v-if="shared">`. A build id is baked into the client and written to `dist/version.json`; the sync socket carries it and the server closes stale tabs with 4426. Vite proxies `/api` and `/ws` to `pnpm server` in dev.

**Tech Stack:** Vue 3, Vite, Vitest + happy-dom, Node server (`server/`), `ws`, pnpm.

**Spec:** this plan's Goal (from the maintainability review, 2026-11-30); DESIGN.md N8/F14/F16/F22 still bind; README Deploy section.

## Global Constraints

- The private Library's behaviour and bundle must not change: `pnpm check:bundle` stays clean (nothing under `src/shared/` reachable statically).
- Exact copy: outdated banner `A new version of Macroplan is out — reload to keep editing.` with a `Reload` button.
- Close code **4426** = the tab's build is older than the server's.
- Commits: Conventional Commits, no trailers of any kind. pnpm only.

## Review Focus

1. A server with no `version.json` (dev, tests) never refuses a tab (Task 2, `accepts any build when the server has no version`).
2. A deploy restarts the server: every open tab reconnects with its old id and must show the banner, not loop (Task 2, `stops reconnecting on 4426`).
3. Shared chrome moved, not changed: every existing shared-mode App test still passes unmodified in intent (Task 1).

---

### Task 1: Move shared-mode chrome out of App.vue

**Files:**

- Create: `src/shared/SharedChrome.vue`, `src/shared/SharedChrome.test.ts`
- Modify: `src/App.vue`, `src/App.test.ts`

**Interfaces:**

- Produces: `SharedChrome.vue` with props `{ shared: SharedState; synced: boolean; activeId: string }` and emits `{ toast: [kind: "ok" | "err", text: string] }` (or whatever App's toast API needs — reuse it), rendering: the Offline/Unsynced banner, the session-ending banner with its sign-in button, the sign-in overlay, the clash warning, and owning the watches on `[activeId, status]` (wasLive) and on `notice`. App loads it with `defineAsyncComponent(() => import("./shared/SharedChrome.vue"))` and renders it once, where the banners render today.
- App keeps: `readonly`, `history`, undo/redo wiring, presence props to header/grid, palette commands (Archive/Restore/Sign out), `attachEditor` — anything that is a prop or command of a non-shared component.

- [ ] **Step 1:** Move the shared App tests that cover the moved chrome into `SharedChrome.test.ts` (mount it with a stub `SharedState`), keeping their assertions; keep App tests that check App wiring (readonly editor, archive hidden, presence props). Run them against the new component → FAIL (missing).
- [ ] **Step 2:** Implement; delete the moved markup, computeds and watches from App.
- [ ] **Step 3:** `pnpm test && pnpm build && pnpm lint && pnpm check:bundle` → pass; `wc -l src/App.vue` reported (expect well under 1100).
- [ ] **Step 4:** Commit `refactor(app): move shared-mode chrome into SharedChrome`

---

### Task 2: Reload stale tabs after a deploy

**Files:**

- Modify: `vite.config.ts`, `src/vite-env.d.ts` (or equivalent), `src/shared/provider.ts` (+ test), `src/library/types.ts`, `src/shared/sharedLibrary.ts` (+ test), `src/shared/SharedChrome.vue` (+ test), `server/sync.ts` (+ test), `server/main.ts`, `docs/operations.md`

**Interfaces:**

- Build id: `vite.config.ts` computes `BUILD_ID = process.env.MACROPLAN_BUILD_ID || Date.now().toString(36)`, exposes it as `define: { __BUILD_ID__: JSON.stringify(BUILD_ID) }`, and a tiny plugin emits `version.json` `{"build": BUILD_ID}` into `dist` on `build` only.
- Server: `attachSync(server, db, opts?: { …existing; build?: string | null })`; `main.ts` reads `<MACROPLAN_STATIC>/version.json` once at start (absent or unreadable → `null`). On upgrade, the client's build is the `v` query parameter of `/ws/<id>?v=<build>`; when the server's build is non-null and differs, accept then close **4426** before sending any plan data.
- Provider: `connectPlan(…, opts?: { …existing; build?: string })` appends `?v=<build>` (default `__BUILD_ID__`); close 4426 → status `"outdated"`, no reconnect. `SharedState.status` gains `"outdated"`.
- SharedChrome: status `outdated` → the banner from Global Constraints with a `Reload` button (`location.reload()`); App's `readonly` is true when not `live` (already).

- [ ] **Step 1: Failing tests**

```ts
// server/sync.test.ts
it("closes 4426 when the tab's build is older than the server's")
it("accepts any build when the server has no version")
it("accepts a tab with the server's build")
// src/shared/provider.test.ts
it("sends its build and stops reconnecting on 4426") // status "outdated"
// src/shared/SharedChrome.test.ts
it("asks to reload when the tab is outdated")
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `pnpm test && pnpm build && pnpm lint && pnpm check:bundle`; `cat dist/version.json` shows a build id; live check: start `GOOGLE_CLIENT_ID=t SIGN_IN_DOMAINS=sezane.com MACROPLAN_DB=/tmp/up.db MACROPLAN_STATIC=dist PORT=18800 node server/main.ts`, connect a `ws` client with a session cookie, same-origin `Origin` and `?v=stale` → close code 4426; stop, delete the DB.
- [ ] **Step 5:** `docs/operations.md`: one paragraph — after a deploy, open tabs show the reload banner; set `MACROPLAN_BUILD_ID` only to pin an id. Commit `feat(shared): ask outdated tabs to reload after a deploy`

---

### Task 3: Shared mode under `pnpm dev`

**Files:**

- Modify: `vite.config.ts`, `README.md`, `.gitignore` (if `.env.local` not ignored)

- [ ] **Step 1:** `vite.config.ts` `server.proxy`: `/api` → `http://localhost:8000`, `/ws` → `{ target: "ws://localhost:8000", ws: true }`, `changeOrigin` left false so `Host` and `Origin` stay `localhost:5173` and the server's Origin check passes.
- [ ] **Step 2:** README Deploy → "Try the shared Library locally": `.env.local` with `VITE_LIBRARY=shared`, `VITE_GOOGLE_CLIENT_ID`, `VITE_SIGN_IN_DOMAINS`; run `GOOGLE_CLIENT_ID=… SIGN_IN_DOMAINS=… MACROPLAN_DB=./data/dev.db pnpm server` and `pnpm dev`; add `http://localhost:5173` to the OAuth client's JavaScript origins. Remove the now-false "pnpm dev only serves the private Library" line. Ensure `.env.local` and `data/` are git-ignored.
- [ ] **Step 3: Verify** — start `pnpm server` (shared env, PORT 8000, temp DB) and `pnpm dev --port 5173` in the background; `curl -s localhost:5173/api/me -o /dev/null -w '%{http_code}'` → `401` (proxied), and a `ws` upgrade through `ws://localhost:5173/ws/x` with `Origin: http://localhost:5173` and no cookie → close 4401 (proxied, Origin accepted); stop both, delete the DB.
- [ ] **Step 4:** Commit `build(dev): proxy the API and sync socket to pnpm server`
