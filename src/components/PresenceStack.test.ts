// @vitest-environment happy-dom
import { describe, it, expect } from "vitest"
import { mount } from "@vue/test-utils"
import PresenceStack from "./PresenceStack.vue"
import type { Person } from "../library/presenceView"

const person = (
  clientId: number,
  name: string,
  block: string | null = null,
  picture: string | null = null,
): Person => ({
  clientId,
  name,
  email: `${name.split(" ")[0].toLowerCase()}@sezane.com`,
  color: "#b91c1c",
  picture,
  block,
})
const FACE = "https://lh3.googleusercontent.com/a/ada=s96-c"

describe("PresenceStack", () => {
  it("shows each Colleague's initials and says where they are", () => {
    const w = mount(PresenceStack, {
      props: { people: [person(1, "Ada Lovelace", "Payments"), person(2, "Bob")] },
    })
    const avatars = w.findAll(".avatar")
    expect(avatars.map((a) => a.find("[aria-hidden]").text())).toEqual(["AL", "B"])
    expect(avatars.map((a) => a.attributes("title"))).toEqual([
      "Ada Lovelace · editing Payments",
      "Bob · in the plan",
    ])
    expect(avatars[0].find(".sr-only").text()).toBe("Ada Lovelace, editing Payments")
  })

  it("shows a photo in a ring of their colour, initials if it fails", async () => {
    const w = mount(PresenceStack, { props: { people: [person(1, "Ada Lovelace", null, FACE)] } })
    const avatar = w.find(".avatar")
    expect(avatar.classes()).toContain("has-face")
    const img = avatar.find("img")
    expect(img.attributes("src")).toBe(FACE)
    expect(img.attributes("referrerpolicy")).toBe("no-referrer")
    expect(img.attributes("alt")).toBe("")
    await img.trigger("error")
    expect(avatar.find("img").exists()).toBe(false)
    expect(avatar.find("[aria-hidden]").text()).toBe("AL")
  })

  it("folds the people past max into +N, never a +1", () => {
    const people = ["Ada", "Bob", "Cy", "Di", "Ed"].map((n, i) => person(i, n))
    const w = mount(PresenceStack, { props: { people, max: 4 } })
    expect(w.findAll(".avatar:not(.more)")).toHaveLength(3)
    const more = w.find(".more")
    expect(more.find("[aria-hidden]").text()).toBe("+2")
    expect(more.find(".sr-only").text()).toBe("and Di, Ed")
    const exact = mount(PresenceStack, { props: { people: people.slice(0, 4), max: 4 } })
    expect(exact.findAll(".avatar")).toHaveLength(4)
    expect(exact.find(".more").exists()).toBe(false)
  })
})
