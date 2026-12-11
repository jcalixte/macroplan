import { computed, readonly, ref, watch, type Ref } from "vue"
import { matchAreas, type AreaKey } from "../model/areaPlan"
import type { Plan } from "../model/types"

const PARAM = "area"

// The Areas the Macroplan pane shows, kept in the URL (?area=…, once per Area,
// empty for the Features with no Area) so a filtered view is a link to share.
// Names are kept as written, never pruned by an edit: renaming an Area by hand
// shows the whole plan, and renaming it back brings the filter back. Renaming
// it with F2 carries the filter over to the new name.
export function useAreaFilter(
  plan: Readonly<Ref<Plan | null | undefined>>,
  planId: Readonly<Ref<string>>,
) {
  const names = ref<string[]>(new URLSearchParams(location.search).getAll(PARAM))

  const keys = computed<AreaKey[]>(() => (plan.value ? matchAreas(plan.value, names.value) : []))
  const all = () => plan.value?.bands.map((b) => b.area ?? null) ?? []
  // Naming every band filters nothing, and must not retitle or re-span the plan.
  const active = computed(() => keys.value.length > 0 && keys.value.length < all().length)
  const visible = computed<AreaKey[]>(() => (active.value ? keys.value : all()))

  function set(next: string[]) {
    names.value = next
    const url = new URL(location.href)
    url.searchParams.delete(PARAM)
    for (const n of next) url.searchParams.append(PARAM, n)
    history.replaceState(history.state, "", url)
  }

  function choose(chosen: AreaKey[]) {
    if (all().every((k) => chosen.includes(k))) return set([])
    set(chosen.map((k) => k ?? ""))
  }

  const shows = (key: AreaKey) => !active.value || keys.value.includes(key)

  function toggle(key: AreaKey) {
    const shown = visible.value
    if (!shown.includes(key)) return choose(all().filter((k) => k === key || shown.includes(k)))
    // Never an empty view: the last shown Area stays.
    if (shown.length > 1) choose(shown.filter((k) => k !== key))
  }

  const only = (key: AreaKey) => set([key ?? ""])

  /** Keep a renamed Area chosen under its new name. */
  function rename(from: string, to: string) {
    const key = from.trim().toLowerCase()
    const same = (n: string) => n.trim().toLowerCase() === key
    if (names.value.some(same)) set(names.value.map((n) => (same(n) ? to : n)))
  }
  const clear = () => set([])

  // A plan link opening carries its filter onto the plan it creates.
  let carry = false
  function carryOver(switchPlan: () => void) {
    carry = true
    try {
      switchPlan()
    } finally {
      carry = false
    }
  }

  // Areas belong to one plan. A shared Library sets its first plan after load,
  // which is not a switch, so the filter from the URL survives it. Synchronous,
  // so a carried switch is seen while it is being carried.
  watch(
    planId,
    (now, before) => {
      if (before && now !== before && !carry) clear()
    },
    { flush: "sync" },
  )

  return {
    names: readonly(names),
    keys,
    active,
    visible,
    shows,
    toggle,
    only,
    rename,
    clear,
    carryOver,
  }
}
