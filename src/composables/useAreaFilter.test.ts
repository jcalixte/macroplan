// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest"
import { nextTick, ref } from "vue"
import { parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import type { Plan } from "../model/types"
import { useAreaFilter } from "./useAreaFilter"

const ODD = 'R&D, "Ops" é'

const source = (comms = "Comms") => `title = "Rollout"

[[feature]]
name = "Loose"
start = 2026-06-01
original = 2026-06-08

[[feature]]
name = "Course"
area = "Training"
start = 2026-06-01
original = 2026-06-08

[[feature]]
name = "Pitch"
area = ${JSON.stringify(comms)}
start = 2026-06-01
original = 2026-06-08

[[feature]]
name = "Lab"
area = ${JSON.stringify(ODD)}
start = 2026-06-01
original = 2026-06-08
`

const build = (comms?: string) => buildPlan(parseMacroplan(source(comms)), "2026-06-17")
const urlAreas = () => new URLSearchParams(location.search).getAll("area")

function setup(id = "a") {
  const plan = ref<Plan | null>(build())
  const planId = ref(id)
  return { plan, planId, filter: useAreaFilter(plan, planId) }
}

beforeEach(() => history.replaceState(null, "", "/?view=macroplan&area=comms#x"))

describe("useAreaFilter", () => {
  it("reads ?area from the URL, matching ignoring case", () => {
    const { filter } = setup()
    expect(filter.keys.value).toEqual(["Comms"])
    expect(filter.active.value).toBe(true)
    expect(filter.shows("Comms")).toBe(true)
    expect(filter.shows("Training")).toBe(false)
  })

  it("shows everything with no ?area", () => {
    history.replaceState(null, "", "/")
    const { filter } = setup()
    expect(filter.active.value).toBe(false)
    expect(filter.shows(null)).toBe(true)
  })

  it("toggle from inactive hides only that Area", () => {
    history.replaceState(null, "", "/")
    const { filter } = setup()
    filter.toggle("Comms")
    expect(filter.keys.value).toEqual([null, "Training", ODD])
    expect(filter.shows("Comms")).toBe(false)
    expect(urlAreas()).toEqual(["", "Training", ODD])
  })

  it("toggling the last hidden Area back clears the filter", () => {
    history.replaceState(null, "", "/")
    const { filter } = setup()
    filter.toggle("Comms")
    filter.toggle("Comms")
    expect(filter.names.value).toEqual([])
    expect(filter.active.value).toBe(false)
    expect(urlAreas()).toEqual([])
  })

  it("adds an Area to an active filter", () => {
    const { filter } = setup()
    filter.toggle("Training")
    expect(filter.keys.value).toEqual(["Training", "Comms"])
  })

  it("never unchecks the last shown Area", () => {
    const { filter } = setup()
    filter.only("Comms")
    filter.toggle("Comms")
    expect(filter.keys.value).toEqual(["Comms"])
  })

  it("carries a chosen Area over to its new name", () => {
    const { plan, filter } = setup()
    filter.rename("COMMS", "Marketing")
    plan.value = build("Marketing")
    expect(urlAreas()).toEqual(["Marketing"])
    expect(filter.keys.value).toEqual(["Marketing"])
    filter.rename("Training", "Learning")
    expect(urlAreas()).toEqual(["Marketing"])
  })

  it("only and clear", () => {
    const { filter } = setup()
    filter.only(null)
    expect(urlAreas()).toEqual([""])
    expect(filter.keys.value).toEqual([null])
    filter.clear()
    expect(urlAreas()).toEqual([])
    expect(location.search).not.toContain("area")
  })

  it("keeps other URL params", () => {
    const { filter } = setup()
    filter.only("Training")
    expect(new URLSearchParams(location.search).get("view")).toBe("macroplan")
    expect(location.hash).toBe("#x")
  })

  it("round-trips awkward names through the URL", () => {
    const { plan, filter } = setup()
    filter.only(ODD)
    const again = useAreaFilter(plan, ref("a"))
    expect(again.keys.value).toEqual([ODD])
  })

  it("keeps names that stop matching", async () => {
    const { plan, filter } = setup()
    plan.value = build("Comms team")
    await nextTick()
    expect(filter.active.value).toBe(false)
    expect(filter.names.value).toEqual(["comms"])
    plan.value = build()
    expect(filter.active.value).toBe(true)
  })

  it("is inactive when it names every band", () => {
    const every = new URLSearchParams([
      ["area", ""],
      ["area", "training"],
      ["area", "Comms"],
      ["area", ODD],
    ])
    history.replaceState(null, "", "/?" + every.toString())
    const { filter } = setup()
    expect(filter.active.value).toBe(false)
    expect(filter.shows(null)).toBe(true)
  })

  it("keeps the filter across a switch it was told to carry", async () => {
    const { planId, filter } = setup("a")
    filter.carryOver(() => (planId.value = "b"))
    await nextTick()
    expect(filter.active.value).toBe(true)
    planId.value = "c"
    await nextTick()
    expect(filter.active.value).toBe(false)
  })

  it("clears only on a switch between two plans", async () => {
    const { planId, filter } = setup("")
    planId.value = "a"
    await nextTick()
    expect(filter.active.value).toBe(true)
    planId.value = "b"
    await nextTick()
    expect(filter.active.value).toBe(false)
    expect(urlAreas()).toEqual([])
  })
})
