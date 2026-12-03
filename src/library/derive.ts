import { shallowRef, computed, watch, type Ref } from "vue"
import { PlanParseError, parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import { longTextHints, versionHint } from "../model/hints"
import type { Plan } from "../model/types"

/**
 * A source's parsed plan, error and hints, keeping the last good render
 * through transient typos (F3). `resetLastGood` drops that memory when the
 * source switches to another plan, so a broken plan shows its own error
 * rather than the previous plan's grid.
 */
export function useDerivedPlan(source: Ref<string>) {
  const lastGood = shallowRef<Plan | null>(null)

  const parsed = computed<{
    plan: Plan | null
    error: string | null
    errorLines: number[]
    version?: number
  }>(() => {
    try {
      const raw = parseMacroplan(source.value)
      return { plan: buildPlan(raw), error: null, errorLines: [], version: raw.version }
    } catch (e) {
      return {
        plan: null,
        error: e instanceof Error ? e.message : String(e),
        errorLines: e instanceof PlanParseError ? e.lines : [],
      }
    }
  })

  watch(
    parsed,
    (p) => {
      if (p.plan) lastGood.value = p.plan
    },
    { immediate: true },
  )

  return {
    plan: computed(() => parsed.value.plan ?? lastGood.value),
    error: computed(() => parsed.value.error),
    errorLines: computed(() => parsed.value.errorLines),
    hints: computed(() => (parsed.value.plan ? longTextHints(parsed.value.plan) : [])),
    versionHint: computed(() => (parsed.value.plan ? versionHint(parsed.value.version) : null)),
    resetLastGood: () => {
      lastGood.value = parsed.value.plan
    },
  }
}
