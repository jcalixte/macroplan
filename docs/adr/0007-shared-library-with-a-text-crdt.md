---
status: accepted, narrows ADR-0002
---

# A shared Library is an opt-in, server-backed mode with a Yjs text CRDT

Sezane colleagues need to edit the same Macroplans together, which a Library in one browser cannot offer. Rather than fork the app, one codebase serves two kinds of deployment: without `GOOGLE_CLIENT_ID` it is the local-only app ADR-0002 describes (`macroplan.apoena.dev` stays this way); with it, the deployment has a **shared Library** and no private one. Colleagues sign in with Google, and the server admits only verified addresses from `SIGN_IN_DOMAINS` (`sezane.com` for the Sezane deployment), checking the ID token as burndown-chart does.

Concurrent edits merge through a **Yjs `Y.Text` holding the TOML source**, synced over a WebSocket. The text stays the source of truth (ADR-0002, `docs/format.md`), so a merge that leaves invalid TOML surfaces like a typo: an error, with the last valid render kept. We rejected a CRDT on the parsed model (it drops comments and layout and would chase a format still moving) and whole-file saves with a version check (they conflict at every review where several people update Statuses). The server is Node + Hono + `node:sqlite`, reusing burndown-chart's auth, because it must load Yjs itself to merge and snapshot; Gleam has no Yjs. Node, not Deno: one runtime for build, tests and server, and Node 22 ships `node:sqlite`.

## Consequences

- **Offline is read-only.** Nothing is cached in the browser; a dropped connection freezes the editor until it resyncs. A character-level merge is safe for edits seconds apart, not for TOML rewritten hours apart.
- **Only the Creator may delete a Macroplan**, yet every Colleague can empty its text. The real safety net is a daily `.toml` snapshot per plan, kept 30 days and restored by the operator.
- **The sync server holds Sezane's planning data** on apoena infrastructure. That is accepted for the pilot; moving it to Sezane's infrastructure means moving one image and one SQLite file.
- **The local-only deployment must not pay for this.** Yjs and the sync client load lazily, only when the server reports a shared Library.
- **The textarea editor has no Yjs binding.** We write one, keeping each Colleague's caret in place under remote edits; it is the riskiest piece.
