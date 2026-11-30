import { ref, shallowRef, computed, watch } from "vue"
import * as v from "valibot"
import { parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import { longTextHints, versionHint } from "../model/hints"
import type { Plan } from "../model/types"
import { SAMPLE_PLAN, RETIRED_SAMPLE_HASHES, sampleHash } from "../data/sample"
import { tutorialPlans } from "../data/tutorial"

const STORAGE_KEY = "macroplan:library"
const LEGACY_KEY = "macroplan:source"

const StoredPlanSchema = v.object({
  id: v.string(),
  name: v.string(),
  source: v.string(),
  // Features and Steps with Steps unfolded in the grid. A view preference, so it lives here
  // beside the plan and never in its portable `.toml` (F11).
  expanded: v.optional(v.array(v.string())),
})
export type StoredPlan = v.InferOutput<typeof StoredPlanSchema>

// The Archive: the last archived plan, restorable even after a reload. One
// slot — archiving another plan deletes this one for good. `seedId` is the
// sample re-seeded when the archived plan was the last one, removed again on
// restore if untouched.
const ArchiveSchema = v.object({
  plan: StoredPlanSchema,
  index: v.number(),
  wasActive: v.boolean(),
  seedId: v.optional(v.string()),
})

const LibrarySchema = v.object({
  version: v.literal(1),
  activeId: v.string(),
  plans: v.array(StoredPlanSchema),
  archived: v.optional(ArchiveSchema),
})
type Library = v.InferOutput<typeof LibrarySchema>

/** The source's title if it fully parses, else null (so the cached name only
 *  ever updates on a valid parse). */
function titleOf(source: string): string | null {
  try {
    return parseMacroplan(source).title
  } catch {
    return null
  }
}

function newStoredPlan(source: string): StoredPlan {
  return { id: crypto.randomUUID(), name: titleOf(source) ?? "Untitled", source }
}

/** An untouched copy of an older shipped sample becomes the current sample,
 *  so a format change never leaves it unparseable. Edited plans are kept. */
function refreshSample(p: StoredPlan): StoredPlan {
  if (!RETIRED_SAMPLE_HASHES.has(sampleHash(p.source))) return p
  return { ...p, name: titleOf(SAMPLE_PLAN) ?? p.name, source: SAMPLE_PLAN }
}

function save(lib: Library): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lib))
  } catch {
    /* localStorage may be full or blocked — autosave is best-effort */
  }
}

/** Resolve the initial library: existing store → legacy migration → fresh seed.
 *  Always persisted before returning so a migrated/seeded library survives a
 *  reload even if the user never edits. */
function loadLibrary(): Library {
  let result: Library | null = null

  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw) {
    try {
      const parsed = v.safeParse(LibrarySchema, JSON.parse(raw))
      if (parsed.success && parsed.output.plans.length > 0) {
        const lib = parsed.output
        if (!lib.plans.some((p) => p.id === lib.activeId)) lib.activeId = lib.plans[0].id
        result = {
          version: 1,
          activeId: lib.activeId,
          plans: lib.plans.map(refreshSample),
          archived: lib.archived,
        }
      }
    } catch {
      /* corrupt JSON → fall through to migration / seed */
    }
  }

  if (!result) {
    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy != null) {
      const p = newStoredPlan(legacy)
      localStorage.removeItem(LEGACY_KEY)
      result = { version: 1, activeId: p.id, plans: [p] }
    } else {
      const seed = newStoredPlan(SAMPLE_PLAN)
      result = { version: 1, activeId: seed.id, plans: [seed] }
    }
  }

  save(result)
  return result
}

/**
 * Owns the Library — the collection of named Macroplans in localStorage
 * (ADR-0002). Exposes the active plan's authoring state (source / parsed plan /
 * error, with the last good render kept through transient typos, F3) plus the
 * switch / create / archive operations over the library.
 */
export function useMacroplan() {
  const lib = ref<Library>(loadLibrary())
  const lastGood = shallowRef<Plan | null>(null)

  const active = computed<StoredPlan>(
    () => lib.value.plans.find((p) => p.id === lib.value.activeId) ?? lib.value.plans[0],
  )

  const source = computed<string>({
    get: () => active.value.source,
    set: (v) => {
      const p = active.value
      p.source = v
      const t = titleOf(v)
      if (t) p.name = t // refresh the cached label only on a valid parse
    },
  })

  const parsed = computed<{ plan: Plan | null; error: string | null; version?: number }>(() => {
    try {
      const raw = parseMacroplan(source.value)
      return { plan: buildPlan(raw), error: null, version: raw.version }
    } catch (e) {
      return { plan: null, error: e instanceof Error ? e.message : String(e) }
    }
  })

  watch(
    parsed,
    (p) => {
      if (p.plan) lastGood.value = p.plan
    },
    { immediate: true },
  )

  // Persist the whole library on any change (best-effort, like the old autosave).
  watch(lib, (l) => save(l), { deep: true })

  // Reset last-good to the target plan's current parse (null if it's broken),
  // so switching to a broken plan shows its own error/empty state rather than
  // the previous plan's grid.
  function switchTo(id: string): void {
    lib.value.activeId = id
    lastGood.value = parsed.value.plan
  }

  return {
    source,
    plan: computed(() => parsed.value.plan ?? lastGood.value),
    error: computed(() => parsed.value.error),
    hints: computed(() => (parsed.value.plan ? longTextHints(parsed.value.plan) : [])),
    versionHint: computed(() => (parsed.value.plan ? versionHint(parsed.value.version) : null)),
    expanded: computed<ReadonlySet<string>>(() => new Set(active.value.expanded ?? [])),
    toggleExpanded: (id: string) => {
      const p = active.value
      const open = new Set(p.expanded ?? [])
      if (open.has(id)) open.delete(id)
      else open.add(id)
      p.expanded = [...open]
    },
    /** Replace the unfolded set wholesale — Unfold all / Fold all. */
    setExpanded: (ids: string[]) => {
      active.value.expanded = [...ids]
    },
    plans: computed(() => lib.value.plans.map((p) => ({ id: p.id, name: p.name }))),
    activeId: computed(() => lib.value.activeId),
    selectPlan: (id: string) => {
      if (lib.value.plans.some((p) => p.id === id)) switchTo(id)
    },
    newPlan: () => {
      // A new plan starts blank. The bundled sample is reserved for a genuinely
      // empty library — first run (loadLibrary) or deleting the last plan
      // (archivePlan) — and the ≥1-plan invariant keeps the library non-empty
      // here, so "+ New" never re-clones the sample over an existing library.
      const p = newStoredPlan("")
      lib.value.plans.push(p)
      switchTo(p.id)
    },
    /** Append a fresh set of lesson plans and open the first. Never touches
     *  existing plans, earlier tutorial copies included: they may be edited. */
    startTutorial: (today: Date | string = new Date()) => {
      const lessons = tutorialPlans(today).map((src) => newStoredPlan(src))
      lib.value.plans.push(...lessons)
      switchTo(lessons[0].id)
    },
    /** Move a plan to the Archive. Returns the name of the plan it pushes out
     *  — deleted for good — if the Archive was already holding one. */
    archivePlan: (id: string): string | null => {
      const idx = lib.value.plans.findIndex((p) => p.id === id)
      if (idx === -1) return null
      const evicted = lib.value.archived?.plan.name ?? null
      const wasActive = lib.value.activeId === id
      const [gone] = lib.value.plans.splice(idx, 1)
      let seedId: string | undefined
      if (lib.value.plans.length === 0) {
        const seed = newStoredPlan(SAMPLE_PLAN)
        seedId = seed.id
        lib.value.plans.push(seed)
        switchTo(seed.id)
      } else if (wasActive) {
        switchTo(lib.value.plans[Math.max(0, idx - 1)].id)
      }
      lib.value.archived = { plan: gone, index: idx, wasActive, seedId }
      return evicted
    },
    /** The plan in the Archive, if any. */
    archived: computed(() => {
      const t = lib.value.archived
      return t ? { id: t.plan.id, name: t.plan.name } : null
    }),
    /** Put the archived plan back where it was, reopening it if it was open. */
    restorePlan: () => {
      const t = lib.value.archived
      if (!t) return
      const plans = lib.value.plans
      const seedAt = plans.findIndex((p) => p.id === t.seedId && p.source === SAMPLE_PLAN)
      if (seedAt !== -1) plans.splice(seedAt, 1)
      plans.splice(Math.min(t.index, plans.length), 0, t.plan)
      lib.value.archived = undefined
      if (t.wasActive || seedAt !== -1) switchTo(t.plan.id)
    },
  }
}
