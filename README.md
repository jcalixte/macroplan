# Macroplan

A week-by-week plan that keeps the receipts on what a team promised to deliver — a simpler cousin of a Gantt chart whose point is not just scheduling but learning from _how our estimates held up over time_.

Each feature reads left-to-right as a story: where it started, what we first promised, every time it slipped, and when it actually shipped — judged honestly against the **first** estimate, never a moved goalpost.

```
           Jun01  Jun08  Jun15  Jun22  Jun29  Jul06  Jul13
Auth       ┣━━━━━━━━━━━━━◉                               Learning  spike OAuth first
Payments   ┣━━━━━━━━━━━━━◯━━━━━━━━━━━━━△━━━━━━▲          Learning  derisk vendors early
Onboarding        ┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━◯   🟢
Search                   ┣━━━━━━━━━━━━━◯━━━━━━━━━━━━━△   🟠 API quota → cache results
Dashboard                       ┣━━━━━━━━━━━━━━━━━━━━◯   🔴 no owner
                                              ┆      ┃
                                             now    MVP go-live
```

**Symbols:** `┣` start · `━` continuation · `◯` original estimate (unmet) · `◉` delivered on time · `△` re-estimate (slip) · `▲` delivered late · `┆` now · `┃` milestone. The last column shows an open Feature's status (🟢 on track, 🟠 at risk, 🔴 off track) with its `Problem → Countermeasure`, and a delivered Feature's Learning.

## Status

**Feature-complete** against the [design](DESIGN.md) and covered by tests — TOML authoring with live reload, a **library** of named plans, the full week × feature grid render, derived on-time/late classification, milestones, and PNG + `.toml` export all work client-side.

## How it works

- Author a plan as **TOML** in an in-app split editor (re-rendered on every keystroke).
- The view is a **CSS-Grid** week × feature layout with the symbol vocabulary, real status colors (🟢/🟠/🔴), a "now" line, sticky feature-name and week-axis panes, and a trailing **Status / Problem / Countermeasure / Learning** column: a chip says which kind of text follows, an in-trouble Feature reads `Problem → Countermeasure`, and a delivered one shows its Learning.
- On-time vs. late is **derived** by the app against the Original Estimate — you never type "late".
- **Milestones** are vertical lines tied to an explicit list of required features.
- Speaks **English and French**, following the browser’s language. A private Library switches from the command palette (kept in this browser); in a shared Library each Colleague picks it on their **Preferences** page (their face, top right, or `,`), and it follows them to every device.
- Group features into **Areas** (`area = "Training"`) — each becomes a labelled band with a rotated label in a left gutter, adding no rows and leaving the date lines unbroken. A plan with no Areas renders exactly as before.
- Break a Feature into **Steps** (`[[step]]`), each starting where the previous one ends, or alongside an earlier one with `with`. The Feature's own `start` anchors its Steps.
- **New plan** opens on a starter: a comment saying where to find help and one Feature running from this week, so the grid draws at once. The editor completes keys and Step names on `Ctrl+Space` (`⌥+Space` on a Mac).
- **Format reference**: `⌘/` / `Ctrl+/` (even while typing) or `R` opens a dialog listing every block and its keys, with the rule behind each and copyable examples. It prints on one A4 sheet.
- **Tutorial**: "Start the tutorial" in the command palette adds six short lesson plans that teach the TOML one idea at a time, dated around the current week.
- **Keyboard-first**: `⌘K` / `Ctrl+K` (or `?`, or `⌥K` / `Alt+K` when the browser keeps `⌘K` for itself) opens a command palette for every action and plan; `1` / `2` / `3` switch panes (source, split, Macroplan), `E` jumps into the source and `Esc` leaves it, `N` new plan, `R` format reference, `[` `]` cycle plans, `C` / `D` copy / download the PNG, `S` downloads the `.toml`. `F2` renames what the editor's caret is on (a Feature, Step, Area, Milestone or Break) and every reference to it: a Feature's Steps and the Milestones that require it, a Step's `parent` and `with`, every Feature in an Area.
- Keep a **library** of named plans in localStorage and switch between them; **export** any plan as a `.toml` file, or the rendered view as a **PNG** to share into Slack or a deck.
- Share a plan as a **link** (`⌘K` → _Copy a link to the Macroplan_, private mode only): the whole source rides in the URL fragment, which never reaches a server. Opening the link adds the plan to the Library, or switches to an identical one already there.
- Export one **Area** as its own PNG (pick it from the ▾ menu after _Copy PNG_, or `⌘K` → _Copy “Training” as PNG_): only its rows, its own Weeks and its Milestones.
- Show only some **Areas** (the _Areas_ menu in the Macroplan bar, or `⌘K` → _Show only “Training”_): their rows, shrunk to their Weeks and Milestones. The choice lives in the link (`?area=Training`), and exports still offer the whole plan and every Area.
- Stack: Vite + Vue 3 + DaisyUI · `smol-toml` (parse) · `html-to-image` (export). Two modes: a static SPA with no backend, or — when the server is given a Google client ID — a **shared Library** that Colleagues sign into and edit together live (see [Deploy](#deploy)).

## Deploy

One image serves both modes. Without `GOOGLE_CLIENT_ID` it serves the static SPA exactly as before: no `/api/*`, no WebSocket, no database. With it, the server adds Google sign-in, the shared Library API and the WebSocket sync, and stamps the mode into `index.html`.

| Variable           | Default                        | Meaning                                                                                                                                       |
| ------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID` | unset                          | Google OAuth client ID. Unset or empty = private mode.                                                                                        |
| `SIGN_IN_DOMAINS`  | none                           | Comma-separated Google Workspace domains allowed to sign in. Required when `GOOGLE_CLIENT_ID` is set; the server refuses to start without it. |
| `MACROPLAN_DB`     | `/data/macroplan.db` (image)   | SQLite file holding plans, updates, snapshots and sessions. Mount `/data` as a volume.                                                        |
| `MACROPLAN_STATIC` | `dist`                         | Directory of the built SPA.                                                                                                                   |
| `PORT`             | `80` (image), `8000` otherwise | Listening port. Healthcheck path: `/healthz`.                                                                                                 |

- **Google OAuth client**: create a Web application client with an External consent screen, scopes `openid email profile`, and the deployed origin as an authorised JavaScript origin.
- **Sessions** last a fixed 7 days and never slide; a banner warns one hour before expiry. WebSocket upgrades require `Origin` to match `Host`.
- **Run**: `pnpm build`, then `pnpm server` (`node server/main.ts`).
- **Try the shared Library locally** (`pnpm dev`, which proxies `/api` and `/ws` to `pnpm server` on port 8000):
  1. Add `http://localhost:5173` to the OAuth client's authorised JavaScript origins.
  2. Create `.env.local` (git-ignored) with `VITE_LIBRARY=shared`, `VITE_GOOGLE_CLIENT_ID=…` and `VITE_SIGN_IN_DOMAINS=…`.
  3. Start the server: `GOOGLE_CLIENT_ID=… SIGN_IN_DOMAINS=… MACROPLAN_DB=./data/dev.db MACROPLAN_STATIC=./no-dist pnpm server`. `./no-dist` does not exist: it has no `version.json`, so the server accepts the `pnpm dev` tab's build (left on `dist`, a stale `dist/version.json` would close every dev tab as outdated), and nothing is served from disk, so the database cannot leak.
  4. In another terminal, run `pnpm dev` and open `http://localhost:5173`.
- **Check**: `pnpm check:bundle` after `pnpm build`, fails if the shared Library code is statically reachable from `dist/index.html`.
- **Operate**: data volume, snapshots, restore and reverse-proxy requirements are in [docs/operations.md](docs/operations.md).

## Documentation

| Document                                                                                                                   | What it covers                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/format.md](docs/format.md)                                                                                           | **The Macroplan TOML format (v5)** — the portable, tool-independent schema: fields, value types, the `macroplan_version` marker, and the render semantics a consumer must honor. Ships a [JSON Schema](public/macroplan.schema.json) and a [reference `.toml`](docs/macroplan.example.toml). |
| [CONTEXT.md](CONTEXT.md)                                                                                                   | **Ubiquitous language** — the glossary: Macroplan, Feature, Step, Duration, Original Estimate, Re-estimate, Delivery, Milestone, Area, Week, Now line, Learning, Status, Problem, Countermeasure, and the symbol legend                                                                      |
| [DESIGN.md](DESIGN.md)                                                                                                     | **Need-driven design (QFD)** — needs, functions, the Need→Function→How→Component cascade, the House/Roof matrices + rendered House of Quality, critical performance budget, trade-offs, and watched tensions                                                                                 |
| [docs/adr/0001-original-estimate-as-baseline.md](docs/adr/0001-original-estimate-as-baseline.md)                           | Why on-time/late is judged against the **Original Estimate**, never a re-estimate                                                                                                                                                                                                            |
| [docs/adr/0002-local-first-no-backend.md](docs/adr/0002-local-first-no-backend.md)                                         | Why the app is **local-first with no backend**, and TOML is the portable source of truth (narrowed by ADR-0007)                                                                                                                                                                              |
| [docs/adr/0003-area-is-a-container-not-a-tag.md](docs/adr/0003-area-is-a-container-not-a-tag.md)                           | Why a Feature belongs to at most one **Area**, rather than carrying many as tags                                                                                                                                                                                                             |
| [docs/adr/0004-nesting-by-parent-name.md](docs/adr/0004-nesting-by-parent-name.md)                                         | Why a child Feature named its **parent** with a flat key instead of nested TOML tables (superseded by ADR-0006)                                                                                                                                                                              |
| [docs/adr/0005-problem-and-countermeasure-replace-note.md](docs/adr/0005-problem-and-countermeasure-replace-note.md)       | Why `note` became a **Problem** and a **Countermeasure**, and why that bumped the format to version 3                                                                                                                                                                                        |
| [docs/adr/0006-steps-are-not-features.md](docs/adr/0006-steps-are-not-features.md)                                         | Why nested items are **Steps** in their own `[[step]]` blocks, not child Features, and why that bumped the format to version 4                                                                                                                                                               |
| [docs/adr/0007-shared-library-with-a-text-crdt.md](docs/adr/0007-shared-library-with-a-text-crdt.md)                       | Why a deployment may opt into a **shared Library** (Google sign-in, Yjs text CRDT, Node server), narrowing ADR-0002 to local-only deployments                                                                                                                                                |
| [docs/adr/0008-a-feature-keeps-its-promise-over-its-steps.md](docs/adr/0008-a-feature-keeps-its-promise-over-its-steps.md) | Why a Feature broken into **Steps** may keep its own **Original Estimate**, the promise its Steps are the plan to meet                                                                                                                                                                       |
| [docs/adr/0009-parallel-steps-with-with.md](docs/adr/0009-parallel-steps-with-with.md)                                     | Why a Step names the Step it runs **alongside** with `with`                                                                                                                                                                                                                                  |
| [docs/adr/0010-a-feature-anchors-its-steps.md](docs/adr/0010-a-feature-anchors-its-steps.md)                               | Why a Feature's own `start` anchors its **Steps**, and why that bumped the format to version 5                                                                                                                                                                                               |
| [docs/operations.md](docs/operations.md)                                                                                   | **Running a shared Library** — the data volume, daily snapshots and purge, restoring a plan, and the reverse-proxy `Host` requirement                                                                                                                                                        |
