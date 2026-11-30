# Area PNG Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export one Area of a Macroplan as a PNG, cropped to that Area's rows and its own Week span.

**Architecture:** A pure model function `areaPlan(plan, area)` derives a smaller `Plan` (C2). The app mounts it in a hidden `PlanHeader` + `MacroplanGrid` host and hands that host to the existing exporter (C6), which already renders an offscreen clone. The exporter learns to take a lazily-resolved element, so the clipboard write still starts inside the user gesture.

**Tech Stack:** Vue 3 + TypeScript, Vitest + happy-dom, `html-to-image` (already lazy-loaded), pnpm.

**Spec:** [DESIGN.md](../../../DESIGN.md) — F23 in §2, its How in §3 (under N5), T21 in §8, rank 8 in §7b. Vocabulary: [CONTEXT.md](../../../CONTEXT.md) (Area, Week, Milestone, Break, Now line).

## Global Constraints

- pnpm only: `pnpm test`, `pnpm build`, `pnpm lint`, `pnpm fmt`.
- F23 target: "one command → PNG with only that Area's rows, its own Week span and its Milestones, titled _Plan · Area_; client-side like F7".
- Title separator is `·` (space, U+00B7, space): `"Q3 Rollout · Training"`.
- Features with no Area get no export: `areaPlan` returns `null` for them, and no command is offered.
- A plan with no Areas offers no new commands.
- The Now line is drawn only when the current Week falls inside the Area's span — the span is never widened to reach today.
- Commits: Conventional Commits, imperative, no trailers of any kind.

## Review Focus

1. **A Milestone that requires Features from several Areas** — the Area image must not flag a Feature it doesn't draw: `requires` and `unmet` are filtered to the Area's Features (Task 1, `filters a shared Milestone to the Area's Features`).
2. **A kept Milestone outside the rows' span** — the line must still be drawn, so it widens the span (Task 1, `widens the span to a kept Milestone`).
3. **A Break straddling the span edge** — clipped to the span, not dropped or overflowing (Task 1, `clips a Break to the span`).
4. **An Area entirely in the past** — no Now line, no stretch to today (Task 1, `drops the Now line outside the span`).
5. **An Area name with spaces and capitals** — a clean download name (Task 2, `areaExportFilename`).

---

## File Structure

- Create `src/model/areaPlan.ts` — `areaPlan()`, pure.
- Create `src/model/areaPlan.test.ts`.
- Modify `src/composables/usePngExport.ts` — lazy export targets, `areaExportFilename()`.
- Modify `src/composables/usePngExport.test.ts`.
- Modify `src/components/MacroplanGrid.vue` (+ `.test.ts`) — the Area label emits `exportArea`.
- Modify `src/App.vue` (+ `App.test.ts`) — hidden Area host, palette commands, label click.
- Modify `README.md` — one line under "How it works".

---

### Task 1: `areaPlan` — derive one Area's Plan

**Files:**

- Create: `src/model/areaPlan.ts`
- Test: `src/model/areaPlan.test.ts`

**Interfaces:**

- Consumes: `Plan`, `FeatureRow`, `MilestoneLine`, `Break` from `src/model/types.ts`; `weekRange` from `src/model/week.ts`.
- Produces: `export function areaPlan(plan: Plan, area: string): Plan | null` — `area` is a `Band.area` label exactly as it appears in `plan.bands`.

- [ ] **Step 1: Write the failing tests**

Build plans with `buildPlan(parseMacroplan(src), TODAY)` (import `parseMacroplan` from `./parse`, as `plan.test.ts` does with `parseCurrent`), `TODAY = "2026-06-17"`. Use one source with two Areas — `Training` (Features `Course` and `Coach`, the latter with two `[[step]]`s) and `Comms` — plus one Feature with no Area, a Milestone `Go-live` requiring `Course` and a `Comms` Feature, and a `[[break]]`. Tests:

```ts
it("keeps only the Area's rows, Steps included", () =>
  expect(ap.rows.map((r) => r.id)).toEqual(["Course", "Coach", "Coach › A", "Coach › B"]))
it("narrows Weeks to the rows' span", () => {
  expect(ap.weeks[0]).toBe(min startWeek of those rows)
  expect(ap.weeks.at(-1)).toBe(max barEndWeek of those rows)
})
it("has one band covering every row", () =>
  expect(ap.bands).toEqual([{ area: "Training", start: 0, span: 4 }]))
it("titles the image Plan · Area", () => expect(ap.title).toBe("Rollout · Training"))
it("filters a shared Milestone to the Area's Features", () => {
  expect(ap.milestones.map((m) => m.name)).toEqual(["Go-live"])
  expect(ap.milestones[0].requires).toEqual(["Course"])
  // unmet likewise filtered: only "Course", if undelivered
})
it("drops a Milestone that names none of its Features")
it("widens the span to a kept Milestone") // Milestone two weeks after the last bar → weeks.at(-1) is the Milestone week
it("clips a Break to the span") // a break starting before weeks[0] → from === weeks[0]; one wholly outside → dropped
it("drops the Now line outside the span") // an Area delivered in March → nowInRange false, weeks end at its last marker
it("returns null for an unknown Area and for the Area-less band")
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/model/areaPlan.test.ts`
Expected: FAIL — cannot resolve `./areaPlan`.

- [ ] **Step 3: Implement `areaPlan(plan, area)` in `src/model/areaPlan.ts`**

Find the band whose `area === area` (none → `null`); rows = `plan.rows.slice(band.start, band.start + band.span)`. Area Features = names of rows with `kind === "feature"`. Keep a Milestone when its `requires` intersects them, with `requires`/`unmet` filtered to them. Span = `weekRange` from the earliest row `startWeek` to the latest of the rows' `barEndWeek` and the kept Milestones' weeks. Breaks: keep those overlapping the span, `from`/`to` clamped to it. `nowWeek` unchanged; `nowInRange` recomputed against the new span. `bands = [{ area, start: 0, span: rows.length }]`. `title = \`${plan.title} · ${area}\``.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm vitest run src/model/areaPlan.test.ts`
Expected: PASS, all tests.

- [ ] **Step 5: Commit**

```bash
git add src/model/areaPlan.ts src/model/areaPlan.test.ts
git commit -m "feat(model): derive one Area's Plan for export"
```

---

### Task 2: Exporter takes a lazy target; Area file names

**Files:**

- Modify: `src/composables/usePngExport.ts`
- Test: `src/composables/usePngExport.test.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces:
  - `export type ExportTarget = HTMLElement | (() => Promise<HTMLElement>)`
  - `copyPng(target?: ExportTarget | null)`, `downloadPng(target?: ExportTarget | null, filename?)`, `sharePng(target: ExportTarget | null | undefined, filename, title)` — same behaviour as today for an element.
  - `export function areaExportFilename(title: string, area: string): string`

- [ ] **Step 1: Write the failing tests**

```ts
it("names an Area export after plan and Area", () =>
  expect(areaExportFilename("Q3 Rollout", "Change management")).toBe(
    "macroplan-q3-rollout-change-management.png",
  ))
it("falls back to plan when the title slugs to nothing", () =>
  expect(areaExportFilename("", "Comms")).toBe("macroplan-plan-comms.png"))
it("resolves a lazy target inside the clipboard write") // copyPng(() => Promise.resolve(el)): navigator.clipboard.write is called once, synchronously before the target resolves, with a ClipboardItem whose blob comes from that element — mock html-to-image's toBlob as the existing tests do
it("downloads from a lazy target") // downloadPng(() => Promise.resolve(el), "x.png") → toBlob called with a clone of el
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/composables/usePngExport.test.ts`
Expected: FAIL — `areaExportFilename` is not exported.

- [ ] **Step 3: Implement**

`render()` takes an `ExportTarget` and awaits the element first when given a function. `copyPng` must still call `navigator.clipboard.write` synchronously in the handler, passing `render(target)` as the `ClipboardItem` promise. `areaExportFilename` = `` `macroplan-${slugify(title) || "plan"}-${slugify(area)}.png` ``.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm vitest run src/composables/usePngExport.test.ts`
Expected: PASS, old and new tests.

- [ ] **Step 5: Commit**

```bash
git add src/composables/usePngExport.ts src/composables/usePngExport.test.ts
git commit -m "feat(export): accept a lazily mounted export target"
```

---

### Task 3: Wire Area export into the app

**Files:**

- Modify: `src/components/MacroplanGrid.vue`, `src/components/MacroplanGrid.test.ts`
- Modify: `src/App.vue`, `src/App.test.ts`
- Modify: `README.md`

**Interfaces:**

- Consumes: `areaPlan` (Task 1); `ExportTarget`, `areaExportFilename`, `copyPng`, `downloadPng` (Task 2).
- Produces: `MacroplanGrid` emits `exportArea: [area: string]`; palette commands with ids `copy-area-png:<area>` and `download-area-png:<area>`.

- [ ] **Step 1: Write the failing tests**

In `MacroplanGrid.test.ts`:

```ts
it("emits exportArea when an Area label is clicked") // mount with a two-Area plan, click the Training label → emitted("exportArea") === [["Training"]]
it("renders the Area label as a button with an accessible name") // role=button, name "Export Training as PNG"
```

In `App.test.ts`, following its existing palette tests:

```ts
it("offers Copy and Download commands per Area") // plan with Areas Training and Comms → labels "Copy “Training” as PNG", "Download “Training” as PNG", same for Comms
it("offers no Area commands for a plan without Areas")
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/components/MacroplanGrid.test.ts src/App.test.ts`
Expected: FAIL on the four new tests.

- [ ] **Step 3: Implement**

- `MacroplanGrid.vue`: the `.arealabel` becomes a `<button type="button" class="arealabel" :aria-label="\`Export ${b.area} as PNG\`">`emitting`exportArea`; keep the rotated look and the `title` tooltip; it must not show inside an export (`.export-root.exporting` already restyles — hover/focus ring off there).
- `App.vue`: `const areaExport = shallowRef<Plan | null>(null)` and a host `<div v-if="areaExport" ref="areaRoot" class="export-root area-host" aria-hidden="true" inert>` containing `<PlanHeader :plan="areaExport" />` and `<MacroplanGrid :plan="areaExport" :expanded="expanded" />`, positioned `fixed; left:-100000px`. A function `areaTarget(area: string): () => Promise<HTMLElement>` sets `areaExport` from `areaPlan(plan, area)`, awaits `nextTick()`, returns `areaRoot.value`, and clears `areaExport` after the export settles. Palette: for each `plan.bands` entry with an `area`, add the two commands to group `"Export"` (no chords). Clicking a label runs the copy command (on a phone, where `canShareFiles()`, share instead — as the header button does).
- `README.md`, "How it works": one bullet — "Export one **Area** as its own PNG (`⌘K` → _Copy “Training” as PNG_, or click the Area's label): only its rows, its own Weeks and its Milestones."

- [ ] **Step 4: Run the whole suite and the build**

Run: `pnpm test && pnpm build && pnpm lint && pnpm fmt:check`
Expected: all tests PASS; build succeeds; lint clean; fmt clean except the pre-existing `src/data/fixtures/sample-2026-06-17.toml`.

- [ ] **Step 5: Commit**

```bash
git add src/components/MacroplanGrid.vue src/components/MacroplanGrid.test.ts src/App.vue src/App.test.ts README.md
git commit -m "feat(export): copy or download one Area as a PNG"
```
