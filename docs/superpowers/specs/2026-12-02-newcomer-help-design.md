# Newcomer help: starter plan and Format reference — design

## Intent

Someone opening Macroplan for the first time should be able to write a plan
without reading the repo. Today the keys of each block live in `docs/format.md`
(repo only), the JSON Schema, and the completion popup behind an unadvertised
Ctrl+Space. A new plan opens on an empty editor that says nothing.

## Goals

1. **Starter plan.** "New plan" opens a small, working plan instead of an empty
   string, with comments pointing at Ctrl+Space and the palette.
2. **Format reference.** A dialog, opened from the palette, listing every block
   with its keys and a short hint for each.

Non-goals: a reference panel beside the editor (later, maybe); restating the
whole of `format.md` in the app; changing the tutorial or the first-run sample.

Anti-goal: a third hand-written copy of the format that drifts from the parser
and the completion popup.

## Approaches

- **A — build the reference from the completion lists (chosen).** The key/hint
  pairs in `completion.ts` already cover every block in English and French.
  The dialog renders them, plus one block description, one rule line and one
  short TOML example per block. A key added to the popup appears in the
  reference. Hints stay short; deeper rules stay in `format.md`, linked.
- B — hand-written reference text per key, in both languages. Richer, but a
  third copy to keep in sync.
- C — render `format.md` in the app. English only, needs a Markdown renderer,
  too long for a beginner.

Picked A for the single source of truth. Picked a dialog over a side panel
"for now".

## Design

### Starter plan

- `newPlan` in both modes (`useMacroplan.ts` local, `sharedLibrary.ts` shared
  via `POST /api/plans`) uses a starter source instead of `""`.
- The starter is built by one function, e.g. `starterPlan(today, strings)` in
  `src/data/`, so both modes share it and it is unit-testable:

  ```toml
  # Ctrl+Space (⌥+Space on a Mac) lists the keys you can write here.
  # ⌘K → "Format reference" for every block, "Start the tutorial" to learn.

  [[feature]]
  name = "First feature"
  start = <this week's Monday>
  original = <3 weeks later>
  ```

- Comment lines and the feature name come from i18n (en, fr), in the reader's
  language at creation time. The palette chord shown is the one the app
  displays elsewhere (`chordKeys(PALETTE)`), so ⌘ vs Ctrl matches the platform.
- In shared mode the starter is saved like any source, so collaborators see it.
- First-run sample and tutorial lessons are unchanged.

### Format reference dialog

- New component `src/components/FormatReference.vue`, a native `<dialog>`
  following `FeatureSheet.vue` (backdrop click and Escape close it).
- Opened by a palette command "Format reference" (group Plan, next to
  "Start the tutorial"). No new global chord.
- `completion.ts` exports the per-block key lists (today `keysOf`) so the
  dialog reads the same data as the popup. No list is duplicated.
- Sections, in order: `[[feature]]`, `[[step]]`, `[[milestone]]`,
  `[[break]]`, top of the file. Each section:
  - header + one-line description of the block (i18n);
  - two-column table: key, hint (from the completion details);
  - one rule line (i18n), e.g. Feature: "A Feature with Steps has no `start`,
    `reestimates` or `delivered`: its Steps give them." Step: "A Step names its
    Feature and is sized in `weeks`, not dated." Feature/Step status: "`problem`
    with at-risk or off-track; `countermeasure` required when at-risk.";
  - a short TOML example.
- Footer link: "Full specification" → `format.md` on the public Gitea repo.

## Left to the builder

- Exact wording of descriptions, rule lines and comments (en + fr).
- Example dates (relative to this week, or fixed) and whether example names
  are translated.
- Styling within the existing DaisyUI look; mobile = full-screen dialog.
- Tests: starter content (dates, both locales, parses without error); dialog
  lists every key `completion.ts` knows for each block; palette command opens it.
