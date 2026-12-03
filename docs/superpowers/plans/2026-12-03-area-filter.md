# Area Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a reader show only some Areas of a Macroplan, with the Weeks shrunk to fit them, shareable through the URL, while every export stays available.

**Architecture:** `areaPlan(plan, area)` generalises to `areasPlan(plan, keys, label)`, the one cut used by both the live grid and the Area export (T21). A small composable holds the chosen Areas as raw names mirrored in `?area=…` and resolves them against the current Plan. `App.vue` feeds the grid the cut Plan; whole-plan exports go through the existing hidden host when a filter is on.

**Tech Stack:** Vue 3 + TypeScript, DaisyUI, Vitest + happy-dom + @vue/test-utils, pnpm.

**Spec:** [docs/superpowers/specs/2026-12-03-area-filter-design.md](../specs/2026-12-03-area-filter-design.md). Vocabulary: [CONTEXT.md](../../../CONTEXT.md) (Area, Week, Milestone, Break, Now line).

## Global Constraints

- pnpm only: `pnpm test`, `pnpm build`, `pnpm lint`, `pnpm fmt`.
- Commits: Conventional Commits, imperative, **no trailers of any kind**.
- URL: `?area=<name>` repeated per Area; the Features with no Area are `?area=` (empty value). Written with `history.replaceState`, never `pushState`. Other params (`view`) and the hash are preserved.
- Names match an Area ignoring case and surrounding space; names matching no Area are ignored; if none match, the full plan shows.
- Milestones: only those naming a Feature in a chosen Area, `requires`/`unmet` narrowed to them. Breaks: any overlapping the span, clipped to it; Breaks never widen the span.
- Title of a cut Plan: `` `${plan.title} · ${label}` ``, label = chosen Areas in plan order joined by `", "`, the Area-less band named by `t.app.noArea`.
- Exports ignore the filter: Copy/Share/Download PNG give the whole plan; the Area menu lists every Area. While filtered, the Area menu and palette add **Current selection**.
- Copy (en / fr): `areas: "Areas"` / `"Domaines"`; `noArea: "No Area"` / `"Sans Domaine"`; `showAll: "Show all"` / `"Tout afficher"`; `currentSelection: "Current selection"` / `"Sélection actuelle"`. Palette: `cmd.showOnly(area)` → `` `Show only “${area}”` `` / `` `Afficher seulement « ${area} »` ``; `cmd.showAllAreas` → `"Show all Areas"` / `"Afficher tous les Domaines"`; `cmd.copySelection` → `"Copy the current selection as PNG"` / `"Copier la sélection actuelle en PNG"`; `cmd.downloadSelection` → `"Download the current selection as PNG"` / `"Télécharger la sélection actuelle en PNG"`.

## Review Focus

1. **An Area renamed while filtered** — the view falls back to the full plan, and renaming it back restores the filter: raw names are never pruned by a plan change (Task 2, `keeps names that stop matching`).
2. **The shared Library sets `activeId` from `""` after load** — the filter from the URL must survive that first assignment; only a switch between two real plans clears it (Task 2, `clears only on a switch between two plans`).
3. **Area names with `&`, `,`, quotes or accents** — they round-trip through the URL unchanged (Task 2, `round-trips awkward names through the URL`).
4. **`?view=` and `?area=` together** — writing one never drops the other (Task 2, `keeps other URL params`).
5. **A Milestone naming Features in two chosen Areas** — it keeps both in `requires`, not just the first Area's (Task 1, `keeps a Milestone's Features from every chosen Area`).

---

## File Structure

- Modify `src/model/areaPlan.ts` — add `AreaKey`, `areasPlan`, `matchAreas`; `areaPlan` delegates.
- Modify `src/model/areaPlan.test.ts`.
- Create `src/composables/useAreaFilter.ts` + `useAreaFilter.test.ts` — chosen names, URL mirror, toggle/only/clear.
- Modify `src/App.vue` + `src/App.test.ts` — shown Plan, filter dropdown, palette, exports.
- Modify `src/i18n/en/app.ts`, `src/i18n/fr/app.ts`.
- Modify `README.md`, `DESIGN.md`.

---

### Task 1: `areasPlan` — cut the Plan to several Areas

**Files:**

- Modify: `src/model/areaPlan.ts`
- Test: `src/model/areaPlan.test.ts`

**Interfaces:**

- Produces:
  - `export type AreaKey = string | null` — a band's Area label exactly as in `plan.bands`, or `null` for the band with no Area.
  - `export function areasPlan(plan: Plan, keys: readonly AreaKey[], label: string): Plan | null` — bands kept in plan order (not `keys` order), `start` renumbered contiguously from 0, the Area-less band keeps `area` absent; span/Milestones/Breaks/Now line as `areaPlan` does today but over all kept rows; title `` `${plan.title} · ${label}` ``; `null` when no key matches a band.
  - `export function matchAreas(plan: Plan, names: readonly string[]): AreaKey[]` — `""` (after trim) → `null` if an Area-less band exists; any other name → the band label it equals ignoring case and surrounding space; unmatched dropped; deduped; result in plan band order.
  - `areaPlan(plan, area)` keeps its signature and output, now `areasPlan(plan, [area], area)`.

- [ ] **Step 1: Write the failing tests** — new `describe("areasPlan")` and `describe("matchAreas")` reusing `build()` from the file:

```ts
describe("areasPlan", () => {
  const plan = build()

  it("keeps the chosen bands in plan order, renumbered", () => {
    const p = areasPlan(plan, ["Comms", "Training"], "Training, Comms")!
    expect(p.bands).toEqual([
      { area: "Training", start: 0, span: 4 },
      { area: "Comms", start: 4, span: 1 },
    ])
    expect(p.rows.map((r) => r.id)).toEqual(["Course", "Coach", "Coach › A", "Coach › B", "Pitch"])
  })

  it("keeps a Milestone's Features from every chosen Area", () => {
    const p = areasPlan(plan, ["Training", "Comms"], "x")!
    expect(p.milestones[0].requires).toEqual(["Course", "Pitch"])
  })

  it("keeps the Area-less band, unlabelled", () => {
    const p = areasPlan(plan, [null], "No Area")!
    expect(p.bands).toEqual([{ start: 0, span: 1 }])
    expect(p.rows.map((r) => r.id)).toEqual(["Loose"])
    expect(p.weeks[0]).toBe("2026-05-04")
    expect(p.milestones).toEqual([])
  })

  it("spans the union of the chosen Areas' rows", () => {
    const p = areasPlan(plan, [null, "Comms"], "x")!
    expect(p.weeks[0]).toBe("2026-05-04")
    expect(p.weeks.at(-1)).toBe("2026-07-06")
  })

  it("titles it Plan · label", () =>
    expect(areasPlan(plan, ["Comms"], "Comms")!.title).toBe("Rollout · Comms"))

  it("is null when no key names a band", () => expect(areasPlan(plan, ["Nope"], "x")).toBeNull())

  it("leaves areaPlan unchanged", () =>
    expect(areaPlan(plan, "Training")).toEqual(areasPlan(plan, ["Training"], "Training")))
})

describe("matchAreas", () => {
  const plan = build()
  it("matches ignoring case and space, in plan order", () =>
    expect(matchAreas(plan, [" comms ", "TRAINING"])).toEqual(["Training", "Comms"]))
  it("reads an empty name as the Area-less band", () =>
    expect(matchAreas(plan, [""])).toEqual([null]))
  it("drops unknown names and duplicates", () =>
    expect(matchAreas(plan, ["Nope", "Comms", "comms"])).toEqual(["Comms"]))
  it("drops an empty name when every Feature has an Area", () => {
    const p = areasPlan(plan, ["Comms"], "x")!
    expect(matchAreas(p, [""])).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify failure** — `pnpm test src/model/areaPlan.test.ts` → FAIL, `areasPlan`/`matchAreas` not exported.

- [ ] **Step 3: Implement** in `src/model/areaPlan.ts`. Band key is `b.area ?? null`. Concatenate the kept bands' row slices; the rest is today's body run over the concatenated rows.

- [ ] **Step 4: Run** — `pnpm test src/model/areaPlan.test.ts` → all PASS (old `areaPlan` tests included).

- [ ] **Step 5: Commit** — `git commit -m "feat(model): cut a Plan to several Areas"`

---

### Task 2: `useAreaFilter` — chosen Areas mirrored in the URL

**Files:**

- Create: `src/composables/useAreaFilter.ts`
- Test: `src/composables/useAreaFilter.test.ts`

**Interfaces:**

- Consumes: `AreaKey`, `matchAreas` (Task 1).
- Produces:

```ts
export function useAreaFilter(
  plan: Readonly<Ref<Plan | null | undefined>>,
  planId: Readonly<Ref<string>>,
): {
  names: Readonly<Ref<string[]>> // raw, as in the URL; "" = no Area
  keys: ComputedRef<AreaKey[]> // matchAreas(plan, names); [] when no plan
  active: ComputedRef<boolean> // keys.length > 0
  shows(key: AreaKey): boolean // !active || keys includes key
  toggle(key: AreaKey): void
  only(key: AreaKey): void
  clear(): void
}
```

Behaviour the tests pin:

- Init reads `new URLSearchParams(location.search).getAll("area")`.
- Every change to `names` rewrites the `area` params (delete all, append each) via `history.replaceState(history.state, "", url)`; other params and the hash stay.
- `toggle(key)`: when inactive, choose every band key except `key`; when `key` is chosen, remove it, unless it is the only one (no-op: never an empty view); otherwise add it. If the result covers every band, `clear()`. `toggle`/`only` write names from keys (`null` → `""`), which drops stale names.
- `only(key)` → just that key. `clear()` → `[]`.
- `watch(planId, (now, before) => { if (before && now !== before) clear() })`.
- A plan change never edits `names`.

- [ ] **Step 1: Write the failing tests** — build plans with `buildPlan(parseMacroplan(src), "2026-06-17")` from a source with Areas `Training`, `Comms`, `R&D, "Ops" é` and one Area-less Feature. Set the URL with `history.replaceState(null, "", "/?view=macroplan&area=comms#x")` before each call. Tests:
  - `reads ?area from the URL, matching ignoring case` → `keys` = `["Comms"]`, `active` true.
  - `toggle from inactive hides only that Area` → `toggle("Comms")` → `keys` = every other band key, `shows("Comms")` false.
  - `toggling the last hidden Area back clears the filter` → `names` `[]`, URL has no `area`.
  - `never unchecks the last shown Area` → `only("Comms")`, `toggle("Comms")` → still `["Comms"]`.
  - `only and clear` → `only(null)` writes `?area=` (`location.search` contains `area=`, `getAll("area")` is `[""]`); `clear()` removes it.
  - `keeps other URL params` → after `only("Training")`: `view=macroplan` still present and `location.hash === "#x"`.
  - `round-trips awkward names through the URL` → `only('R&D, "Ops" é')`, then a fresh `useAreaFilter` on the same plan has `keys` = `['R&D, "Ops" é']`.
  - `keeps names that stop matching` → `plan.value` replaced by one where `Comms` is renamed: `active` false, `names` still `["comms"]`; restored plan → `active` true again.
  - `clears only on a switch between two plans` → `planId` `""` → `"a"`: filter kept; `"a"` → `"b"`: cleared.

- [ ] **Step 2: Run** — `pnpm test src/composables/useAreaFilter.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement `useAreaFilter`** per the interface above.

- [ ] **Step 4: Run** — same command → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: hold the Area filter in the URL"`

---

### Task 3: Show the filtered plan, with a filter menu and palette commands

**Files:**

- Modify: `src/App.vue`, `src/i18n/en/app.ts`, `src/i18n/fr/app.ts`
- Test: `src/App.test.ts`

**Interfaces:**

- Consumes: `areasPlan`, `AreaKey` (Task 1); `useAreaFilter` (Task 2), called with `plan` and `activeId`.
- Produces in `App.vue` (Task 4 relies on them):
  - `bandKeys = computed<AreaKey[]>` — every band's key in plan order.
  - `areaLabel(key: AreaKey): string` — `key ?? t.value.app.noArea`.
  - `shown = computed<Plan | null>` — `filter.active` ? `areasPlan(plan, filter.keys, keys.map(areaLabel).join(", ")) ?? plan` : `plan`.
  - i18n keys from Global Constraints (`areas`, `noArea`, `showAll`, `currentSelection`, `cmd.showOnly`, `cmd.showAllAreas`, `cmd.copySelection`, `cmd.downloadSelection`) in both locales.

UI: the live `PlanHeader` and `MacroplanGrid` get `shown` instead of `plan`. `parentNames` (Fold all) reads `shown`. A DaisyUI dropdown sits in the pane bar just before Fold all, rendered only when some band has an Area. Its button reads `t.app.areas`, or `` `${t.app.areas} · ${filter.keys.length}` `` while active, with `aria-label` the same. The list has one checkbox row per `bandKeys` entry, labelled `areaLabel(key)`, `checked` = `filter.shows(key)`, `@change` → `filter.toggle(key)`, and a `t.app.showAll` button (disabled when inactive) → `filter.clear()`. Palette (group `g.View`, only when some band has an Area): one `{ id: "show-only:<label>", label: cmd.showOnly(areaLabel(key)), current: active && keys is exactly [key], run: () => filter.only(key) }` per band key, plus `{ id: "show-all-areas", label: cmd.showAllAreas, run: filter.clear }` while active. The Area-less band gets an id of `"show-only:"`.

- [ ] **Step 1: Write the failing tests** — `describe("App — Area filter")`, reusing the `feat`/`mountSource` helpers pattern from `App — Area export` (source: `Loose` with no Area, `Course` in `Training`, `Pitch` in `Comms` with a later start). Call `history.replaceState(null, "", "/")` in `beforeEach`. Tests:
  - `draws only the Areas in ?area` → URL `/?area=comms`; grid `plan` prop rows = `["Pitch"]`; `PlanHeader` title ends `· Comms`.
  - `shows the whole plan when no name matches` → `/?area=nope`; grid rows = all three.
  - `unchecking an Area in the menu hides it and writes the URL` → uncheck `Training` checkbox; rows = `["Loose", "Pitch"]`; `new URLSearchParams(location.search).getAll("area")` = `["", "Comms"]`; button text `Areas · 2`.
  - `Show all clears the filter` → from `/?area=Comms`, click Show all; rows = all; no `area` param.
  - `offers Show only per Area, No Area included` → palette ids `["show-only:", "show-only:Training", "show-only:Comms"]`; no `show-all-areas` until filtered.
  - `has no filter for a plan without Areas` → no menu, no `show-only:` commands.
  - `folds all over the shown rows only` → nested Features in two Areas; filter to one; Fold-all button unfolds only that Area's parents (`expanded` prop).

- [ ] **Step 2: Run** — `pnpm test src/App.test.ts -t "Area filter"` → FAIL.

- [ ] **Step 3: Implement** the wiring, menu, palette commands and i18n strings as specified above.

- [ ] **Step 4: Run** — `pnpm test src/App.test.ts` → PASS (existing suites included); `pnpm build` → no type errors.

- [ ] **Step 5: Commit** — `git commit -m "feat: filter the Areas the Macroplan shows"`

---

### Task 4: Exports ignore the filter; Current selection; docs

**Files:**

- Modify: `src/App.vue`, `README.md`, `DESIGN.md`
- Test: `src/App.test.ts`

**Interfaces:**

- Consumes: `shown`, `areaLabel`, `bandKeys`, `filter` (Task 3); `areaExportFilename(title, area)` from `usePngExport`.
- Produces: the hidden host generalised. `areaExport` becomes `offscreen = shallowRef<Plan | null>`; `areaTarget(area)` becomes `offscreenTarget(make: () => Plan | null): () => Promise<HTMLElement>`; `exportArea(area, run)` becomes `exportOffscreen(make, run)`, which keeps the busy guard and the `finally` clearing. Area exports pass `() => plan.value && areaPlan(plan.value, area)`.

Behaviour:

- `wholeTarget(): ExportTarget` — `filter.active` ? `offscreenTarget(() => plan.value)` : `exportRoot.value`. Copy PNG, Share, Download (buttons and palette `copy-png`/`download-png`/`share-png`) all use it, through `exportOffscreen` when filtered so the host is cleared.
- Current selection = the live `exportRoot` (already the cut Plan). While `filter.active`, the Area menu gets a first entry `t.app.currentSelection` (copy, or share on `canShare`, titled `shown.title`), followed by a divider. The palette adds `copy-selection-png` (`cmd.copySelection`) and `download-selection-png` (`cmd.downloadSelection`, filename `areaExportFilename(plan.title, label)` where label is the joined `areaLabel`s).

- [ ] **Step 1: Write the failing tests** — in `describe("App — Area filter")`, spying `copyPng`/`downloadPng` the way `App — Area export` already does:
  - `Copy PNG exports the whole plan while filtered` → `/?area=Comms`, click Copy PNG; the resolved target's `PlanHeader` title is the plan title (no `·`), and its grid has all three rows; the hidden host is gone afterwards.
  - `Copy PNG still captures the live grid when unfiltered` → target is `exportRoot` (same as `still copies the whole plan from Copy PNG`).
  - `the Area menu keeps every Area while filtered` → `/?area=Comms`; menu lists `Current selection`, `Training`, `Comms`.
  - `Current selection copies the filtered view` → target resolves to the live export root; its title ends `· Comms`.
  - `offers selection commands only while filtered` → `copy-selection-png`/`download-selection-png` present with `/?area=Comms`, absent at `/`.

- [ ] **Step 2: Run** — `pnpm test src/App.test.ts -t "Area"` → FAIL.

- [ ] **Step 3: Implement** the export changes.

- [ ] **Step 4: Docs.**
  - `README.md`, after the Area export bullet: `- Show only some **Areas** (the _Areas_ menu in the Macroplan bar, or `⌘K` → _Show only “Training”_): their rows, shrunk to their Weeks and Milestones. The choice lives in the link (`?area=Training`), and exports still offer the whole plan and every Area.`
  - `DESIGN.md`: add row **F25** _Show only chosen Areas_ under **Share** after F23 (target: "≥1 Areas → only their rows, Weeks and Milestones; kept in the URL; exports unaffected"); in §3 add F25 after F23 with How "the live grid renders `areasPlan(plan, keys)`, the same cut as F23 (T21)"; C6's row mentions "whole plan while filtered (off-screen grid)"; add F25 to C6's Functions column.

- [ ] **Step 5: Verify** — `pnpm test` → all PASS; `pnpm lint` → clean; `pnpm fmt`; `pnpm build` → OK; `pnpm check:bundle` → OK.

- [ ] **Step 6: Commit** — `git commit -m "feat: keep exports whole while the Areas are filtered"` (then `docs: describe the Area filter` for README/DESIGN if kept separate).
