# Newcomer help Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "New plan" opens a small working starter plan, and a "Format reference" dialog lists every block's keys.

**Architecture:** A pure `starterPlan()` builds the starter source; `Library.newPlan` gains an optional source, and App passes the starter in both private and shared modes. The completion module exports its per-block key lists; a new `FormatReference.vue` `<dialog>` renders them with i18n descriptions, rule lines and examples, opened by a palette command.

**Tech Stack:** Vue 3 + TypeScript, DaisyUI/Tailwind, Vitest + @vue/test-utils (happy-dom), pnpm.

**Spec:** `docs/superpowers/specs/2026-12-02-newcomer-help-design.md`

## Global Constraints

- Every user-facing string exists in `src/i18n/en/*` and `src/i18n/fr/*`; fr is typed `Widen<typeof en>` and uses French typography (narrow no-break space before `:` `;` `?` `!`).
- Starter comments name the completion keys as `Ctrl+Space` (non-Apple) / `⌥+Space` (Apple) and the palette chord as `chordKeys(PALETTE)` joined with `+` (e.g. `⌘+K`, `Ctrl+K`).
- Starter feature: `start` = this week's Monday, `original` = 3 weeks later.
- First-run sample, tutorial lessons, and `openSource` are unchanged.
- The reference's key lists come from `completion.ts`; no key list is duplicated.
- Footer link: `https://git.apoena.dev/julien/macroplan/src/branch/main/docs/format.md`.
- Conventional Commits, no co-author trailers. Verify with `pnpm test`, `pnpm run build` (vue-tsc), `pnpm run lint`, `pnpm run fmt:check`.

## Review Focus

- Starter in French: still parses (French quotes/apostrophes inside TOML strings and comments must not break TOML) — test in Task 1.
- New plan from the PlanSwitcher's "＋ New plan" link, not only the palette — both must get the starter — test in Task 2.
- A key added to `completion.ts` must appear in the reference without touching the dialog — test in Task 3 iterates the exported lists.
- Escape / backdrop closes the reference, and global shortcuts don't fire while it's open (same guard as `inspecting`) — test in Task 4.
- Phone width: dialog fits the viewport and scrolls (styling; check by reading the CSS, no test).

---

### Task 1: `starterPlan()` and its strings

**Files:**

- Create: `src/data/starter.ts`, `src/data/starter.test.ts`, `src/i18n/en/starter.ts`, `src/i18n/fr/starter.ts`
- Modify: `src/i18n/en/index.ts`, `src/i18n/fr/index.ts` (register `starter`)

**Interfaces:**

- Produces:
  - `en/starter.ts` default export `{ completeHint: (keys: string) => string, paletteHint: (keys: string) => string, featureName: string }`
  - `starterPlan(today: Date | string, strings: Messages["starter"], keys: { complete: string; palette: string }): string` in `src/data/starter.ts`

Copy (en): `completeHint` → `` `# ${keys} lists the keys you can write here.` ``; `paletteHint` → `` `# ${keys} → "Format reference" for every block, "Start the tutorial" to learn.` ``; `featureName` → `First feature`. French equivalents written by the implementer (palette command names must match Task 4's fr labels and the existing fr `cmd.tutorial` wording).

Output shape:

```
<completeHint>
<paletteHint>

[[feature]]
name = "<featureName>"
start = <mondayOf(today)>
original = <addWeeks(monday, 3)>
```

ending with a newline.

- [ ] **Step 1: Write the failing tests** in `src/data/starter.test.ts` (TODAY = `"2026-12-02"`, a Wednesday):
  - `"dates the feature from this week's Monday to three weeks later"`: source contains `start = 2026-11-30` and `original = 2026-12-21`.
  - `"parses and builds into one Feature in both languages"`: for `en` and `fr` strings, `buildPlan(parseMacroplan(src), TODAY).rows` has length 1, and the row name equals `strings.featureName`.
  - `"names the keys it is given"`: with `{ complete: "⌥+Space", palette: "⌘+K" }`, source contains both strings and every line before `[[feature]]` is blank or starts with `#`.
- [ ] **Step 2: Run** `pnpm vitest run src/data/starter.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement** the i18n files, register them, and `starterPlan` using `mondayOf`/`addWeeks` from `src/model/week.ts`.
- [ ] **Step 4: Run** `pnpm vitest run src/data/starter.test.ts` — PASS; `pnpm run build` — no type errors.
- [ ] **Step 5: Commit** `feat(starter): build a starter plan for new plans`

### Task 2: New plans open the starter

**Files:**

- Modify: `src/library/types.ts:60`, `src/composables/useMacroplan.ts:170`, `src/shared/sharedLibrary.ts:576`, `src/App.vue` (palette "new" command at ~478, PlanSwitcher `@new` at ~674)
- Test: `src/composables/useMacroplan.test.ts`, `src/App.test.ts`

**Interfaces:**

- Consumes: `starterPlan` (Task 1), `chordKeys`, `isApple` from `src/composables/shortcuts.ts`, `PALETTE` in App.
- Produces: `Library.newPlan(source?: string): void` — default `""`. Shared posts `{ source }` to `/api/plans`.

- [ ] **Step 1: Write the failing tests**
  - `useMacroplan.test.ts`: `"newPlan opens the source it is given"` → `m.newPlan('title = "X"\n')`; `m.source.value` is `'title = "X"\n'`. The existing blank-plan test stays (no argument → `""`).
  - `App.test.ts` (shared stub library via `stubLibrary()`/`mountShared`): `"a new plan from the palette or the switcher opens the starter"` → run the palette command `id: "new"`, then emit `new` from the `PlanSwitcher` component; `library.newPlan` was called twice, each time with a string containing `[[feature]]` and `Ctrl+Space` or `⌥+Space`.
- [ ] **Step 2: Run** `pnpm vitest run src/composables/useMacroplan.test.ts src/App.test.ts` — the two new tests FAIL.
- [ ] **Step 3: Implement.** In App add `function createPlan()` that calls `newPlan(starterPlan(new Date(), t.value.starter, { complete: isApple ? "⌥+Space" : "Ctrl+Space", palette: chordKeys(PALETTE).join("+") }))`; wire it to the palette "new" command and the PlanSwitcher `@new`. `isApple` is already exported from `shortcuts.ts`.
- [ ] **Step 4: Run** `pnpm test` — all PASS; `pnpm run build` clean.
- [ ] **Step 5: Commit** `feat(library): open a starter plan on New plan`

### Task 3: Export the per-block key lists

**Files:**

- Modify: `src/components/completion.ts` (`type Block`, `keysOf`)
- Test: `src/components/completion.test.ts`

**Interfaces:**

- Produces: `export type Block = "plan" | "feature" | "step" | "milestone" | "break"`; `export function blockKeys(d: CompletionDetails = enEditor.completion): Record<Block, Completion[]>` (rename of `keysOf`; internal callers updated).

- [ ] **Step 1: Write the failing test** `"exports each block's keys, the ones the popup offers"`: `blockKeys().feature.map(k => k.label)` equals `["name","start","original","reestimates","delivered","status","learning","problem","countermeasure","area"]`, and `blockKeys().break` labels equal `["name","from","to"]`.
- [ ] **Step 2: Run** `pnpm vitest run src/components/completion.test.ts` — FAIL (no export).
- [ ] **Step 3: Implement** the rename + exports.
- [ ] **Step 4: Run** the same file — PASS.
- [ ] **Step 5: Commit** `refactor(completion): export the key lists per block`

### Task 4: Format reference dialog and palette command

**Files:**

- Create: `src/components/FormatReference.vue`, `src/components/FormatReference.test.ts`, `src/i18n/en/reference.ts`, `src/i18n/fr/reference.ts`
- Modify: `src/i18n/en/index.ts`, `src/i18n/fr/index.ts`, `src/i18n/en/app.ts` + `fr/app.ts` (`cmd.reference`), `src/App.vue`, `src/App.test.ts`

**Interfaces:**

- Consumes: `blockKeys`, `Block` (Task 3); `t.value.editor.completion` for hints.
- Produces:
  - `en/reference.ts`: `{ title: string, close: string, fullSpec: string, blocks: Record<Block, { header: string; description: string; rule: string; example: string }> }`. `header` is the literal block header (`[[feature]]`, …; for `plan`: the localized "Top of the file"). `example` is TOML text with fixed 2027 dates.
  - `FormatReference.vue`: props `{ open: boolean }`, emits `close`. Same `<dialog>` open/close watch, backdrop click and `@cancel.prevent` as `FeatureSheet.vue`; `aria-labelledby` the title.
  - `cmd.reference` = `"Format reference: every block and its keys"` (en).

Section order: `feature`, `step`, `milestone`, `break`, `plan`. Each section: header (monospace), description, a two-column table (key in monospace, hint), the rule line, the example in a `<pre>`. Footer: link with `target="_blank" rel="noopener"` to the format.md URL from Global Constraints. Rule lines (en):

- feature: "A Feature with Steps has no `start`, `reestimates` or `delivered`: its Steps give them. Write `problem` when at-risk or off-track; `countermeasure` is required when at-risk."
- step: "A Step names its `feature` and is sized in `weeks`, not dated. Each Step starts when the one before it ends."
- milestone: "`requires` names Features, never Steps."
- break: "Without `to`, the break is a single week."
- plan: "Every key here is optional. `start` and `end` only widen the plan."

- [ ] **Step 1: Write the failing tests**
  - `FormatReference.test.ts` (happy-dom, `showModal`/`close` polyfills as in `FeatureSheet.test.ts`):
    - `"lists every key the completion popup knows, per block"`: mounted `open: true`; for each `[block, keys]` of `blockKeys()`, the section for that block contains every `label`.
    - `"closes on Escape and on the backdrop"`: dispatching `cancel` on the dialog and clicking the dialog element each emit `close`.
    - `"speaks French"`: after `chooseLocale("fr")`, the title is the fr `reference.title`; reset to `null` after.
  - `App.test.ts`: `"opens the format reference from the palette"` → command `id: "reference"`, group `"Plan"`, placed right after `"tutorial"`; running it sets `FormatReference`'s `open` prop to `true`; while open, pressing `+` on `document.body` leaves the grid zoom unchanged.
- [ ] **Step 2: Run** `pnpm vitest run src/components/FormatReference.test.ts src/App.test.ts` — FAIL.
- [ ] **Step 3: Implement** the i18n files, the component, and in App: `const referenceOpen = ref(false)`, the palette command, `<FormatReference :open="referenceOpen" @close="referenceOpen = false" />`, and add `referenceOpen.value` to the `onKeydown` early-return guard beside `inspecting`. Styling: follow `FeatureSheet.vue`'s panel; max width ~40rem, `max-height: 90dvh` with internal scroll; full width on `max-sm`.
- [ ] **Step 4: Run** `pnpm test`, `pnpm run build`, `pnpm run lint`, `pnpm run fmt:check` — all clean.
- [ ] **Step 5: Commit** `feat(reference): list every block's keys in a Format reference dialog`
