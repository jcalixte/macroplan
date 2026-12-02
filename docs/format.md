# Macroplan TOML Format — v5

The portable, tool-independent definition of a **Macroplan**: a week-by-week
delivery plan that records what a team promised, every time an estimate slipped,
and when work actually shipped — judged against the **first** estimate, never a
moved goalpost.

This document is the contract. Any tool can produce or consume a `.toml` file
that conforms to it and render the same plan. The [macroplan app](../README.md)
is one such consumer; nothing here is specific to it.

- **Machine-readable schema:** [`macroplan.schema.json`](../public/macroplan.schema.json),
  served at `https://macroplan.apoena.dev/macroplan.schema.json` (JSON Schema
  2020-12; validates the TOML-decoded structure).
- **Reference file:** [`macroplan.example.toml`](macroplan.example.toml)
  (exercises every field and state; a conformance sample).
- **Serialization:** [TOML v1.0.0](https://toml.io). Values use TOML's native
  types — dates are **bare date literals**, not quoted strings (see _Dates_).

## Versioning

A file MAY declare the format version at the top level:

```toml
macroplan_version = 1
```

- **Optional.** An absent marker means the current version (`5`).
- **Integer**, monotonically increasing. This document defines version **5**,
  which writes nested items as **Steps**, `[[step]]` blocks
  ([ADR-0006](adr/0006-steps-are-not-features.md)), and anchors a Feature's
  Steps on the Feature's own `start`
  ([ADR-0010](adr/0010-a-feature-anchors-its-steps.md)). Version **4** is the
  same format with that `start` written on the Feature's first leaf Step
  instead. Version **3** is version 4
  with nesting written as `[[feature]]` blocks carrying a `parent`
  ([ADR-0004](adr/0004-nesting-by-parent-name.md), superseded by ADR-0006).
  Version **2** is version 3 with a single free `note` in place of `problem` and
  `countermeasure`, and none of the Status rules that go with them
  ([ADR-0005](adr/0005-problem-and-countermeasure-replace-note.md)). Version
  **1** is version 2 without nesting (`parent`, `weeks`, `reestimate_weeks`).
- A consumer that understands version _N_ **MUST reject** a file declaring a
  version **greater than** _N_ (rather than silently mis-rendering it), and
  SHOULD accept any version ≤ _N_ it still supports.
- The version is bumped only for a **breaking** change to the schema or render
  semantics below — a new optional field does not require a bump.

Producers SHOULD emit `macroplan_version` so a file self-describes its target,
and SHOULD emit the lowest version that describes the plan: `5` only when it
uses `[[step]]`, `3` when it uses `problem` or `countermeasure`, `2` when it
nests with `parent`, so older tools keep reading every plan they can. A file
that **declares** `1` and uses `parent` MUST be rejected, and so must a file
that declares `1` or `2` and uses `problem` or `countermeasure`, or that
declares `3` or less and uses `[[step]]`.

**Reading an older file.**

- A v1 or v2 `note` is read as the Feature's `problem`, whatever its Status, so
  no authored text is lost. The Status rules (see _Status_) apply to v3, v4 and v5
  files only: a v2 at-risk Feature without a Countermeasure is still valid.
  Because an absent marker means v5, an unmarked file that uses `note` is
  rejected; declaring `macroplan_version = 2` makes it valid again.
- A v4 file is read under its own rules: its first leaf Step carries the
  chain's `start`, and its Feature with Steps carries none. Because an absent
  marker means v5, an unmarked file written that way is rejected with a
  pointer: move `start` to the Feature, or declare `macroplan_version = 4`.
- A v2 or v3 file is read under its own rules, and each nested `[[feature]]`
  (one with a `parent`) becomes a Step of the top-level Feature at the root of
  its chain. Its `parent` is resolved by name, as it was written, and its
  Milestones may still require any of them.
- A v4 or v5 file (declared, or unmarked) that writes a `[[feature]]` with `parent`,
  `weeks` or `reestimate_weeks` is rejected with a pointer: write the block as
  `[[step]]` with `feature = "<top-level Feature>"`, or declare
  `macroplan_version = 3`. Migrating a file means exactly that, plus raising
  the version.

## Top-level fields

| Key                 | Required | Type              | Default                | Meaning                                                                                                             |
| ------------------- | -------- | ----------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `macroplan_version` | no       | integer (`1`–`5`) | `5`                    | Format version (see above).                                                                                         |
| `title`             | no       | string            | `"Untitled Macroplan"` | Display name of the plan.                                                                                           |
| `start`             | no       | date              | auto-fit               | Left edge of the plan's week span. **Only extends** the span; never clips a feature.                                |
| `end`               | no       | date              | auto-fit               | Right edge of the plan's week span. **Only extends** the span; never clips a feature. Not in a week before `start`. |

Zero or more `[[feature]]`, `[[step]]`, `[[milestone]]` and `[[break]]` blocks
follow.

## `[[feature]]`

A main deliverable, read left-to-right as a story: where it started, what was
first promised, every slip, and when it shipped. A Feature is dated, never sized
in weeks, and never nests: a Feature broken down has [Steps](#steps).

| Key              | Required     | Type                                         | Default | Meaning                                                                                                                                                                                                                                                                   |
| ---------------- | ------------ | -------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | **yes**      | non-empty string                             | —       | Identifies the feature; the **join key** for a milestone's `requires`.                                                                                                                                                                                                    |
| `start`          | **yes**      | date                                         | —       | The week work began. With Steps, the week its first Step starts.                                                                                                                                                                                                          |
| `original`       | see _Steps_  | date                                         | —       | The **Original Estimate** — the immovable baseline all lateness is judged against ([ADR-0001](adr/0001-original-estimate-as-baseline.md)). Required on a Feature without Steps; optional with Steps ([ADR-0008](adr/0008-a-feature-keeps-its-promise-over-its-steps.md)). |
| `reestimates`    | no           | array of dates                               | `[]`    | Each later week the estimate slipped to (a slip, `△`). Order-independent.                                                                                                                                                                                                 |
| `delivered`      | no           | date                                         | —       | The week the feature actually shipped. Absent → still in flight.                                                                                                                                                                                                          |
| `learning`       | no           | string                                       | —       | A post-delivery takeaway.                                                                                                                                                                                                                                                 |
| `status`         | no           | `"on-track"` \| `"at-risk"` \| `"off-track"` | —       | In-flight confidence. Meaningful only while undelivered.                                                                                                                                                                                                                  |
| `problem`        | see _Status_ | non-empty string                             | —       | Why the feature is in trouble, stated as fact. At-risk or off-track only (v3+).                                                                                                                                                                                           |
| `countermeasure` | see _Status_ | non-empty string                             | —       | The action that answers the Problem. Required when at-risk; forbidden otherwise (v3+).                                                                                                                                                                                    |
| `area`           | no           | non-empty string                             | —       | The **Area** this feature belongs to — a named group of features sharing a discipline or owner. Absent → ungrouped. Its Steps sit in it.                                                                                                                                  |

**A Feature with Steps** keeps its `start`: its first leaf Step starts that
week ([ADR-0010](adr/0010-a-feature-anchors-its-steps.md)). It carries no
`reestimates` or `delivered`: they are derived from its Steps. It may keep `original`, the promise its Steps
are the plan to meet; without it, its Original Estimate is derived from its
Steps too ([ADR-0008](adr/0008-a-feature-keeps-its-promise-over-its-steps.md)).
It keeps `status`, `problem`, `countermeasure`, `learning` and `area`, because
those are judgements.

**Constraint — unique names:** feature `name` values MUST be unique within a
plan. Because milestone `requires` resolves by name, a duplicate would make a
requirement ambiguous. Conforming consumers reject duplicates. An `area` does
**not** scope names — uniqueness is plan-wide, so `requires` keeps naming
features across areas.

## `[[milestone]]`

A dated checkpoint that depends on a set of features being delivered by then.

| Key        | Required | Type             | Default | Meaning                                                             |
| ---------- | -------- | ---------------- | ------- | ------------------------------------------------------------------- |
| `name`     | **yes**  | non-empty string | —       | Display name of the milestone.                                      |
| `week`     | **yes**  | date             | —       | When the milestone falls due.                                       |
| `requires` | no       | array of strings | `[]`    | Feature `name`s that must be delivered on/before `week` to meet it. |

From v4 a `requires` entry that names no Feature is **rejected**: that catches
typos, and a Step's name too, since a Milestone never names a Step. In a v2 or
v3 file such an entry counts as **unmet** (it can never be satisfied).

## `[[break]]`

A run of weeks when work on the product pauses: an infrastructure or release freeze, a team holiday, an offsite.

```toml
[[break]]
name = "Christmas break"
from = 2026-12-21
to = 2027-01-01
```

| Key    | Required | Type             | Default      | Meaning                          |
| ------ | -------- | ---------------- | ------------ | -------------------------------- |
| `name` | **yes**  | non-empty string | —            | Label of the period.             |
| `from` | **yes**  | date             | —            | The first paused week.           |
| `to`   | no       | date             | same as from | The last paused week, inclusive. |

`to` before `from` (by week) is rejected. Breaks may overlap. A Break is
**drawn only**: it moves no authored date, no Duration, no Forecast,
and lateness is still judged against `original`. It was added after version
`2` as an optional block, so it does not bump the version.

## Value types

### Dates → weeks

Every date field is a **calendar date**, written as a TOML bare date literal:

```toml
original = 2026-06-15
reestimates = [2026-06-29, 2026-07-13]
```

- **Canonical form is the bare date literal.** A quoted `"2026-06-15"` string is
  _tolerated_ on input for convenience, but producers SHOULD emit bare literals
  so the same plan always serializes identically.
- **Any day snaps to its ISO-week Monday.** A Macroplan's unit is the week, keyed
  by the Monday (yyyy-mm-dd) of the ISO week containing the date. `2026-06-17`
  (a Wednesday) and `2026-06-15` (that Monday) denote the **same week**. Every
  conforming renderer MUST apply this snapping, or dates land in the wrong column.

### Areas

An **Area** groups features into a labelled band. A feature belongs to **at
most one** Area — it is a container, not a tag
([ADR-0003](adr/0003-area-is-a-container-not-a-tag.md)).

```toml
[[feature]]
name = "Manager briefing pack"
area = "Communication"
```

- **Optional.** A file with no `area` anywhere is a valid, ungrouped plan — the
  key was added after version `1` and does **not** bump the version, because a
  new optional field is not a breaking change.
- **Non-empty.** `area = ""` is rejected. Omit the key to say "ungrouped";
  there is deliberately only one way to express that.
- **Matched case-insensitively, after trimming surrounding whitespace.**
  `"training"`, `"Training"` and `" Training "` are the **same** Area.
- **Labelled by first spelling.** When spellings differ, the band is labelled
  with the first one that appears in the file — a renderer never invents a
  capitalization the author didn't type.

### Steps

A Feature is broken down into **Steps**, each its own `[[step]]` block. A Step is
a piece of a Feature sized by a Duration rather than dated, in a chain where
each waits for the one before. A Step may itself be broken down into Steps, to
any depth. Steps are never written with TOML's nested tables, and never at the
top of the plan: every Step names its Feature
([ADR-0006](adr/0006-steps-are-not-features.md), which supersedes
[ADR-0004](adr/0004-nesting-by-parent-name.md)).

```toml
[[feature]]
name = "Payments"
area = "Platform"
start = 2026-06-01   # the first leaf Step starts here

[[step]]
feature = "Payments"
name = "Vendor contract"
weeks = 2
delivered = 2026-06-15

[[step]]
feature = "Payments"
name = "Integration"
weeks = 3
reestimate_weeks = [4]
```

A Step carries:

| Key                | Required                | Type                                         | Default | Meaning                                                                                                                     |
| ------------------ | ----------------------- | -------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| `name`             | **yes**                 | non-empty string                             | —       | Identifies the Step; unique within its Feature.                                                                             |
| `feature`          | **yes**                 | non-empty string                             | —       | The `name` of the Feature the Step belongs to. Names no Feature → rejected.                                                 |
| `parent`           | no                      | non-empty string                             | —       | The `name` of another Step of the **same Feature** this Step is part of. Absent → the Step belongs to the Feature directly. |
| `weeks`            | on a Step without Steps | integer ≥ 1                                  | —       | The planned **Duration**, in weeks.                                                                                         |
| `reestimate_weeks` | no                      | array of integers ≥ 1                        | `[]`    | Re-estimated Durations, each longer than the one before.                                                                    |
| `start`            | no                      | date                                         | —       | On a later leaf Step, the week it starts, unlinked from its predecessor. Not on the first leaf Step.                        |
| `with`             | no                      | non-empty string                             | —       | The `name` of an earlier Step of the same Feature this one starts alongside.                                                |
| `delivered`        | no                      | date                                         | —       | The week the Step shipped. Absent → still in flight.                                                                        |
| `learning`         | no                      | string                                       | —       | A post-delivery takeaway.                                                                                                   |
| `status`           | no                      | `"on-track"` \| `"at-risk"` \| `"off-track"` | —       | In-flight confidence (see _Status_).                                                                                        |
| `problem`          | see _Status_            | non-empty string                             | —       | Why the Step is in trouble, stated as fact.                                                                                 |
| `countermeasure`   | see _Status_            | non-empty string                             | —       | The action that answers the Problem.                                                                                        |

**Which keys a block may carry depends on where it sits:**

| Position                                       | Carries                                                                                              | Must not carry                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Feature without Steps                          | `start`, `original` (both required), `reestimates`, `delivered`                                      | `weeks`, `reestimate_weeks`, `parent`                     |
| Feature with Steps                             | `start` (required), `original` (optional), `status`, `problem`, `countermeasure`, `learning`, `area` | `reestimates`, `delivered` — both derived                 |
| Step without Steps                             | `weeks` (required), `reestimate_weeks`, `delivered`; `start` or `with`                               | `original`, `reestimates`, `area`                         |
| Step with Steps                                | `status`, `problem`, `countermeasure`, `learning`                                                    | `start`, `with`, `delivered`, `weeks`, `reestimate_weeks` |
| First leaf Step of a Feature, in reading order | as a Step without Steps; it starts at its Feature's `start`                                          | `start`, `with`                                           |

- **A Step's Feature and parent resolve by name.** `feature` names a
  `[[feature]]`. `parent`, when present, names a Step of that same Feature; when
  absent, the Step belongs to the Feature itself. A `parent` naming no Step of
  that Feature, naming the Step itself, or forming a cycle is rejected.
- **Name scopes.** Feature names are unique across the plan. Step names are
  unique within their Feature, at any depth, and may repeat across Features:
  both "Payments" and "Search" can have a Step named "Design". A Step may also
  share its name with a Feature. A Step is
  identified by its Feature and its name, written `Payments › Design`
  (U+203A) in messages and in the app.
- **Siblings form a chain, in file order**: each starts the week after the one
  before it ends. Reading order is the order of the `[[step]]` blocks in the
  file.
- **The Feature's `start` anchors its Steps**: the first leaf Step in reading
  order starts that week. Every other date follows from the Durations.
- **A later leaf Step may set its own `start` to unlink it** from its
  predecessor: it starts that week whatever its predecessor does, even
  overlapping it or after a gap, and the chain carries on from it. Its
  predecessor's slips no longer reach it, and delivering before its
  predecessor is not out of order. Only a leaf Step carries `start`: to unlink
  a Step that has Steps, set it on its first leaf Step. It may not start
  before its Feature's `start`.
- **A later leaf Step may set `with` to start alongside an earlier Step** of
  its Feature: it starts the week that Step starts, in the planned chain and
  in the real one, so a slip before that Step moves both, while that Step's
  own slips do not reach it. Naming a Step with Steps means its first leaf
  Step. The Step after them waits for whichever ends later. It is out of
  order only where the named Step would be; delivering before the named Step
  is not. `with` naming no Step of the Feature, the Step itself, or a Step
  that does not start before it in reading order is rejected, and so is
  `with` together with `start`, on the first leaf Step, or on a Step with
  Steps.
- **`reestimate_weeks` only grows.** Each value is longer than `weeks` and the
  value before it: a Re-estimate is always a slip.
- **`area` belongs to the Feature.** A Step sits in its Feature's Area and
  never names one; `original` and `reestimates` are a Feature's keys, and a
  Step that writes them is rejected with a pointer to `weeks` and
  `reestimate_weeks`.
- **A Milestone requires Features only.** From v4, a `requires` entry that names
  no Feature, including a Step's name, is rejected. What is promised outside
  the team is a Feature: a part of a Feature that a Milestone needs is its
  own Feature. Requiring a Feature with Steps means requiring its derived
  Delivery.

### Status

The enum `on-track` \| `at-risk` \| `off-track`. No other value is valid. Lateness
is **derived, never authored** — there is deliberately no "late" status.

From v3, an undelivered Feature's or Step's texts must agree with its Status:

| Status      | `problem` | `countermeasure` |
| ----------- | --------- | ---------------- |
| absent      | forbidden | forbidden        |
| `on-track`  | forbidden | forbidden        |
| `at-risk`   | optional  | **required**     |
| `off-track` | optional  | forbidden        |

An at-risk feature without a Countermeasure is off-track by definition, and an
off-track one with a Countermeasure is at-risk, so both are rejected. A
**delivered** Feature or Step (one with Steps: every Step delivered) is exempt: its Status,
Problem and Countermeasure are ignored, so recording a delivery never forces a
cleanup.

Keep `problem`, `countermeasure` and `learning` to one line: 80 characters or
fewer, the way an A3 states them. Longer text is still valid; the editor flags
it as a hint, not an error, and the plan renders.

## Render semantics (the contract a renderer must honor)

Two tools should draw the same plan from the same file. These rules are as much
a part of the format as the fields:

1. **On-time vs. late is judged only against `original`** — never a re-estimate
   ([ADR-0001](adr/0001-original-estimate-as-baseline.md)). `delivered ≤ original`
   (by week) is on time; `delivered > original` is late.
2. **Marker vocabulary** per feature:
   - `◯` **original** — the Original Estimate week, while undelivered.
   - `△` **re-estimate** — one per `reestimates` entry.
   - `◉` **delivered on time** — a delivery on/before `original`. It **subsumes**
     the `◯` (no separate original marker is drawn).
   - `▲` **delivered late** — a delivery after `original`; the `◯` baseline is
     **kept** alongside it.
   - dashed `△` / `◌` **forecast** — computed (rule 9), never earlier than the
     current week. Drawn while undelivered, and only when it differs from the
     latest estimate: a dashed `△` when it lands later (a slip nobody has
     recorded yet), `◌` when it lands earlier. A top-level feature's forecast is its latest estimate, or the
     current week once overdue.
3. **Bar extent.** A feature's bar runs from `start` to its furthest marker. A
   delivered bar ends at its delivery. An **overdue** feature (undelivered, and
   already past its furthest estimate relative to "now") keeps running to the
   current week. When a Forecast lands after the latest estimate, the bar runs
   **dashed** from the latest estimate to the dashed `△`.
4. **Area banding.** Features are grouped into contiguous bands, one per Area.
   Bands appear in order of **first appearance** of the Area in the file;
   within a band, features keep their authored order. A Feature's
   Steps move with it, each Step directly followed by the Steps it contains. Features with **no**
   `area` form a single unlabelled band rendered **first**. Grouping therefore
   reorders rows relative to the file — a plan with no Areas is the degenerate
   case where every feature sits in that leading band and nothing moves.
5. **Plan span.** The rendered week range runs from the earliest to the latest
   week among all features' markers and all milestones. Optional `start`/`end`
   only widen this range with lead-in / trailing weeks; a marker outside them is
   never clipped. Areas do **not** affect the span.
6. **Milestone met/unmet.** A required feature is **unmet** at a milestone if it
   is undelivered, delivered _after_ the milestone `week`, or names no existing
   feature. Areas do not scope this: a milestone may require features from any
   number of Areas.
7. **Breaks.** Every week from `from` to `to` is shaded across all
   rows and labelled with the Break's `name`. Breaks never
   widen the span: only the weeks already in range are shaded. Use `end` to
   pad a plan out to a holiday that falls after its last marker.
8. **"Now".** The current week (Monday of today) drives overdue extension, the
   floor of every undelivered forecast, and the "now" line. It is contextual, not stored in the file.
9. **Chains.** Within a Feature, two chains are derived from the Feature's
   `start`, walking its leaf Steps in reading order:
   - **Planned** — each leaf Step runs for `weeks` from the week after the
     latest Original Estimate among the leaf Steps before it since the last
     `start` (or from its own `start`, or from its `with` Step's planned
     start); the last week is its **Original Estimate**. Computed from the file alone, it never
     moves.
   - **Real** — a leaf Step with its own `start` starts that week, and the leaf
     Steps before it no longer count for the rest of the chain. A leaf Step
     with `with` starts the week its named Step really starts. Every other
     leaf Step starts the week after the **latest** week any earlier leaf Step
     occupies: its delivery, or its forecast while undelivered. Its
     **forecast** is that start plus its latest Duration (the last
     `reestimate_weeks` value, else `weeks`), minus one week, and never
     earlier than the current week while undelivered: an overdue leaf Step
     pushes the rest of the chain from "now", before it is delivered. Each
     `reestimate_weeks` value draws a `△` at the real start plus that
     Duration. An early delivery pulls later Steps earlier, just as a late one
     pushes them back.
   - A leaf Step delivered while an earlier one in its chain (since the last
     `start`) is undelivered, or delivered later, is **out of order**: drawn
     as recorded, and flagged.
10. **Features and Steps with Steps.** Its start is its earliest Step's start
    (for a Feature, its own `start`),
    its Original Estimate is the latest of its Steps', and its forecast is the
    latest of its Steps'. A Feature that authors `original` keeps that as its
    Original Estimate instead: when its forecast lands after it, it is
    slipping, and the cause is the Step that moved or, when none did, the
    breakdown itself. It is delivered once **every** Step is, in the week
    the last of them was delivered, and is judged on-time/late against its own
    Original Estimate (rule 1). It never draws `△`. A Milestone
    requires Features only; requiring a Feature with Steps means requiring its
    derived delivery.
11. **Folding.** A renderer may fold a Feature's Steps. Fold state is a view
    preference and is never stored in the file; folding never changes the week
    span.
12. **Status / Problem / Countermeasure / Learning.** Every row says what kind of text it shows. A
    delivered feature shows its `learning` behind a _learned_ label, or just
    "delivered on time" / "delivered late". An undelivered feature always
    shows its Status word. With no Status it reads from the Forecast instead:
    "slipping +Nw" when the Forecast lands N weeks after the latest estimate,
    followed by its cause ("pushed by <feature>" when an earlier link of the
    chain pushed it, "overdue" when it is the cause itself); otherwise "in
    flight" once its start week has come, "planned" before. An at-risk or off-track
    feature then reads `problem → countermeasure`; with no Countermeasure
    (always the case off-track) it shows the problem alone, without the arrow.
    Each text gets at most two lines in a column of bounded width, so one long
    sentence never widens the grid; the full text opens in a popover from the
    cell, by pointer, keyboard or touch.

## Plan links

A link can carry a whole plan, so it can be shared with no server:

```
https://<host>/#plan=1.<payload>
```

`<payload>` is the plan's source, byte for byte (comments included), encoded
as UTF-8, compressed with raw DEFLATE (RFC 1951, no zlib or gzip header), then
written in base64url (RFC 4648 §5) without `=` padding. `1` is the link
format version. The plan sits in the fragment, so browsers never send it to the
server. A reader MUST refuse a version it does not know.

In a browser:

```js
const packed = new Blob([source]).stream().pipeThrough(new CompressionStream("deflate-raw"))
const bytes = new Uint8Array(await new Response(packed).arrayBuffer())
const link = `${base}#plan=1.${bytes.toBase64({ alphabet: "base64url", omitPadding: true })}`
```

The macroplan app's private Library opens such a link as a new plan, or
switches to the plan with the same source if it already holds one.

## Notes for implementers

- **Unknown keys.** The JSON Schema is strict (`additionalProperties: false`) so
  editors flag typos like `titel`. The reference parser is more lenient — it
  ignores unrecognized top-level keys, but rejects an unknown `[[block]]`
  name, since a misspelled header would silently drop the whole block.
  Producers SHOULD NOT emit unknown keys.
- **Empty plan.** A file with no features and no milestones is valid; with an
  authored `start`/`end` it renders as an empty grid across that span.
- **Editor integration.** Point [Taplo](https://taplo.tamasfe.dev)-based editors
  at the schema with a directive on the first line of a plan file:
  `#:schema https://macroplan.apoena.dev/macroplan.schema.json`.

## See also

- [CONTEXT.md](../CONTEXT.md) — the ubiquitous language (Feature, Original
  Estimate, Re-estimate, Delivery, Milestone, Area, Week, Status, Problem,
  Countermeasure, Learning, Step, Duration, Forecast).
- [ADR-0001](adr/0001-original-estimate-as-baseline.md) — why lateness is judged
  against the Original Estimate.
- [ADR-0002](adr/0002-local-first-no-backend.md) — why the `.toml` file is the
  portable source of truth.
- [ADR-0003](adr/0003-area-is-a-container-not-a-tag.md) — why a feature belongs
  to at most one Area.
- [ADR-0004](adr/0004-nesting-by-parent-name.md) — why nesting names its
  parent with a flat key rather than nested tables. Superseded by ADR-0006,
  but its `parent` key lives on in `[[step]]` and in v2/v3 files.
- [ADR-0006](adr/0006-steps-are-not-features.md) — why nested items are Steps,
  written as `[[step]]` blocks, behind version 4.
- [ADR-0010](adr/0010-a-feature-anchors-its-steps.md) — why a Feature's
  `start` anchors its Steps, behind version 5.
- [ADR-0005](adr/0005-problem-and-countermeasure-replace-note.md) — why `note`
  became a Problem and a Countermeasure, behind version 3.
