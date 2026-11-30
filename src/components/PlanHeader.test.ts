// @vitest-environment happy-dom
import { describe, it, expect } from "vitest"
import { mount } from "@vue/test-utils"
import PlanHeader from "./PlanHeader.vue"
import { parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import { SAMPLE_PLAN } from "../data/sample"

const plan = buildPlan(parseMacroplan(SAMPLE_PLAN), "2026-06-17")
const person = (clientId: number, name: string, color: string, picture: string | null = null) => ({
  clientId,
  name,
  email: `${name.toLowerCase()}@sezane.com`,
  color,
  picture,
  block: null,
})
const FACE = "https://lh3.googleusercontent.com/a/ada=s96-c"

describe("PlanHeader presence", () => {
  it("shows avatars of the Colleagues in the plan", () => {
    const w = mount(PlanHeader, {
      props: { plan, people: [person(1, "Ada Lovelace", "#b91c1c"), person(2, "Bob", "#5eead4")] },
    })
    const avatars = w.findAll(".avatar")
    expect(avatars.map((a) => a.text())).toEqual(["AL", "B"])
    expect(avatars.map((a) => a.attributes("title"))).toEqual(["Ada Lovelace", "Bob"])
  })

  it("shows a Colleague's photo in a ring of their colour, initials if it fails", async () => {
    const w = mount(PlanHeader, {
      props: { plan, people: [person(1, "Ada Lovelace", "#b91c1c", FACE)] },
    })
    const avatar = w.find(".avatar")
    expect(avatar.classes()).toContain("has-face")
    const img = avatar.find("img")
    expect(img.attributes("src")).toBe(FACE)
    expect(img.attributes("referrerpolicy")).toBe("no-referrer")
    expect(img.attributes("alt")).toBe("")
    expect(avatar.text()).toBe("")
    await img.trigger("error")
    expect(avatar.find("img").exists()).toBe(false)
    expect(avatar.text()).toBe("AL")
  })

  it("shows none without people", () => {
    expect(mount(PlanHeader, { props: { plan } }).find(".avatar").exists()).toBe(false)
    expect(
      mount(PlanHeader, { props: { plan, people: [] } })
        .find(".avatar")
        .exists(),
    ).toBe(false)
  })
})
