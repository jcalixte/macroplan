// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest"
import { mount } from "@vue/test-utils"
import MacroplanGrid from "./MacroplanGrid.vue"
import { parseMacroplan } from "../model/parse"
import { buildPlan } from "../model/plan"
import { SAMPLE_PLAN } from "../data/sample"
import { chooseLocale } from "../i18n"

const plan = buildPlan(parseMacroplan(SAMPLE_PLAN), "2026-06-17")

function mountGrid() {
  return mount(MacroplanGrid, { props: { plan } })
}

describe("MacroplanGrid renders the sample plan", () => {
  it("renders one row per feature, in order", () => {
    const names = mountGrid()
      .findAll(".namecell")
      .map((n) => n.text())
    expect(names).toEqual(["Auth", "Payments", "Dashboard", "Search", "Notifications"])
  })

  it("renders the right markers per feature", () => {
    const rows = mountGrid().findAll(".namecell")
    // each feature row is namecell + week cells + learncell; grab the row text via the grid
    const grid = mountGrid()
    const text = grid.text()
    expect(rows).toHaveLength(5)
    // on-time, late, and slip glyphs all present somewhere in the grid
    expect(text).toContain("◉") // Auth delivered on time
    expect(text).toContain("▲") // Payments delivered late
    expect(text).toContain("△") // re-estimates
    expect(text).toContain("◯") // open original estimates
  })

  it("draws a now column and the milestone header", () => {
    const w = mountGrid()
    expect(w.find(".col-now").exists()).toBe(true)
    expect(w.text()).toContain("now")
    expect(w.text()).toContain("MVP go-live")
  })

  it("heads the trailing column Status / Learning", () => {
    expect(mountGrid().find(".learnhead").text()).toBe("Status / Learning")
  })

  it("labels every trailing cell with a chip saying which kind of text follows", () => {
    const cells = mountGrid().findAll(".learncell")
    const chips = cells.map((c) => c.find(".chip").text())
    // Auth, Payments delivered with a Learning; Dashboard, Search, Notifications in flight
    expect(chips).toEqual(["learned", "learned", "off track", "at risk", "on track"])
    expect(cells[1].text()).toContain("Vendor lead time")
  })

  it("reads an unjudged slip as slipping, naming the Step it comes from", () => {
    const src =
      `[[feature]]\nname = "Pay"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Contract"\nfeature = "Pay"\nweeks = 1\n` +
      `[[step]]\nname = "Build"\nfeature = "Pay"\nweeks = 2\n`
    const w = mount(MacroplanGrid, {
      props: { plan: buildPlan(parseMacroplan(src), "2026-06-17") },
    })
    // Folded, the parent still names the cause: Contract, due 06-01, lands this week.
    const cell = w.find(".learncell")
    expect(cell.find(".chip").text()).toBe("slipping +2w")
    expect(cell.find(".chip").classes()).toEqual(
      expect.arrayContaining(["chip-slip", "text-ink-warning"]),
    )
    expect(cell.find(".cause").text()).toBe("pushed by Pay › Contract")
  })

  it("lights up only in-flight Features in trouble: tinted row and filled chip", () => {
    const w = mountGrid()
    const rows = w.findAll(".plan-grid > .row")
    const lit = rows.map((r) => r.classes().find((c) => c.startsWith("row-")) ?? null)
    expect(lit).toEqual([null, null, "row-off-track", "row-at-risk", null])
    const fills = w.findAll(".learncell .chip-fill").map((c) => c.text())
    expect(fills).toEqual(["off track", "at risk"])
  })

  it("reads Problem → Countermeasure on an at-risk Feature", () => {
    const search = mountGrid().findAll(".learncell")[3]
    expect(search.find(".problem").text()).toBe("Third-party search API is flaky.")
    expect(search.find(".countermeasure").text()).toBe("Spike a fallback on the in-house index.")
    const button = search.find("button.celltext")
    const pop = search.find(".cellpop")
    expect(pop.attributes("popover")).toBeDefined()
    expect(button.attributes("popovertarget")).toBe(pop.attributes("id"))
    expect(pop.findAll("dd").map((d) => d.text())).toEqual([
      "Third-party search API is flaky.",
      "Spike a fallback on the in-house index.",
    ])
  })

  it("puts the Countermeasure on its own line, after the Problem, led by the arrow", () => {
    const trouble = mountGrid().findAll(".learncell")[3].find(".trouble")
    const lines = trouble.element.children
    expect(lines).toHaveLength(2)
    expect(lines[0].classList.contains("problem")).toBe(true)
    expect(lines[1].classList.contains("cm-line")).toBe(true)
    expect(trouble.find(".cm-line .arrow").text()).toBe("→")
  })

  it("gives every popover its own id, and a Learning one to delivered Features", () => {
    const w = mountGrid()
    const ids = w.findAll(".cellpop").map((p) => p.attributes("id"))
    expect(new Set(ids).size).toBe(ids.length)
    const payments = w.findAll(".learncell")[1]
    expect(payments.find(".cellpop dt").text()).toBe("Learning")
  })

  it("shows no arrow on an off-track Feature: no Countermeasure", () => {
    const dashboard = mountGrid().findAll(".learncell")[2]
    expect(dashboard.find(".problem").text()).toBe("No owner since the reorg.")
    expect(dashboard.find(".arrow").exists()).toBe(false)
    expect(dashboard.find(".countermeasure").exists()).toBe(false)
    expect(dashboard.findAll(".cellpop dd").map((d) => d.text())).toEqual([
      "No owner since the reorg.",
      "None yet",
    ])
  })

  it("shows no text on an on-track Feature, only its chip", () => {
    const notifications = mountGrid().findAll(".learncell")[4]
    expect(notifications.text()).toBe("on track")
  })

  it("labels week columns", () => {
    expect(mountGrid().text()).toContain("Jun 15")
  })
})

describe("F8 — Area gutter", () => {
  const feat = (name: string, area?: string) =>
    `[[feature]]\nname = "${name}"\nstart = 2026-06-01\noriginal = 2026-06-15\n` +
    (area ? `area = ${JSON.stringify(area)}\n` : "")

  const grid = (source: string) =>
    mount(MacroplanGrid, { props: { plan: buildPlan(parseMacroplan(source), "2026-06-17") } })

  const grouped = () => grid(feat("Deck", "Training") + feat("Loose") + feat("Email", "Comms"))

  it("draws one gutter cell per band, labelled and spanning its Features", () => {
    const cells = grouped().findAll(".areacell")
    expect(cells.map((c) => c.text())).toEqual(["", "Training", "Comms"])
    expect(cells.map((c) => c.attributes("style"))).toEqual([
      expect.stringContaining("grid-row: 2 / span 1"), // ungrouped, leading
      expect.stringContaining("grid-row: 3 / span 1"),
      expect.stringContaining("grid-row: 4 / span 1"),
    ])
  })

  it("adds no rows — the grid still has exactly one namecell per Feature", () => {
    expect(grouped().findAll(".namecell")).toHaveLength(3)
  })

  it("collapses the gutter to zero width when nothing is grouped", () => {
    const plain = grid(feat("A") + feat("B"))
    expect(plain.find(".macroplan").attributes("style")).toContain("--area-w: 0rem")
    expect(plain.findAll(".areacell")).toHaveLength(1) // one unlabelled band
    expect(plain.find(".areacell").text()).toBe("")
  })

  it("opens the gutter to 2rem as soon as one Feature has an Area", () => {
    expect(grouped().find(".macroplan").attributes("style")).toContain("--area-w: 2rem")
  })

  it("widens the gutter to a third line when a capped label cannot fit on two", () => {
    const width = (area: string) =>
      grid(feat("A", area) + feat("B", "Core"))
        .find(".macroplan")
        .attributes("style")
    expect(width("Florian & Lorraine")).toContain("--area-w: 2rem")
    expect(width("Sézanify Morgane & Kevin")).toContain("--area-w: 2.8rem")
    expect(width("A very long Area name that no three lines could ever hold")).toContain(
      "--area-w: 2.8rem",
    )
  })

  it("keeps a milestone flag on its own week once a gutter is present (F6 × F8)", () => {
    const ms = `[[milestone]]\nname = "Go-live"\nweek = 2026-06-15\n`
    const withArea = grid(feat("A", "Training") + ms)
    const without = grid(feat("A") + ms)
    // Same week → same grid column in both; only the gutter's width differs.
    const col = (w: ReturnType<typeof grid>) => w.find(".ms-flag").attributes("style")
    expect(col(withArea)).toEqual(col(without))
    expect(col(withArea)).toContain("grid-column: 5") // gutter, name, then 3 weeks in
  })

  it("bands the default sample plan into Platform and Product", () => {
    const cells = mountGrid().findAll(".areacell")
    expect(cells.map((c) => c.text())).toEqual(["Platform", "Product"])
    expect(cells.map((c) => c.attributes("style"))).toEqual([
      expect.stringContaining("grid-row: 2 / span 2"),
      expect.stringContaining("grid-row: 4 / span 3"),
    ])
  })

  it("rules every row that opens a band after the first, gutter to Status", () => {
    const rows = grouped().findAll(".row")
    expect(rows.map((r) => r.classes("band-start"))).toEqual([false, true, true])
    const cells = grouped().findAll(".areacell")
    expect(cells.map((c) => c.classes("band-start"))).toEqual([false, true, true])
  })

  it("draws no frontier when nothing is grouped", () => {
    expect(grid(feat("A") + feat("B")).findAll(".band-start")).toHaveLength(0)
  })

  it("floors a labelled band so a label never breaks mid-word", () => {
    const cells = grid(feat("A", "Change management") + feat("B")).findAll(".areacell")
    const style = (text: string) => cells.find((c) => c.text() === text)!.attributes("style")
    expect(style("Change management")).toContain("--area-ch: 10")
    expect(style("")).not.toContain("--area-ch")
  })

  it("floors a labelled band at its best two-line split, the most the 2rem gutter holds", () => {
    const style = (area: string) => grid(feat("A", area)).find(".areacell").attributes("style")
    expect(style("Florian & Lorraine")).toContain("--area-ch: 9")
    expect(style("John & Anne")).toContain("--area-ch: 6")
    expect(style("Platform")).toContain("--area-ch: 8")
  })

  it("truncates a long label with a tooltip rather than overflowing a 1-row band", () => {
    const label = grid(feat("A", "Change management")).find(".arealabel")
    expect(label.attributes("title")).toBe("Change management")
  })
})

describe("MacroplanGrid — nested Features (F10, F11)", () => {
  const nested =
    `[[feature]]\nname = "Ops"\nstart = 2026-06-01\noriginal = 2026-06-08\narea = "Platform"\n` +
    `[[feature]]\nname = "Payments"\narea = "Platform"\nstart = 2026-06-01\n` +
    `[[step]]\nname = "Vendor contract"\nfeature = "Payments"\nweeks = 2\ndelivered = 2026-06-15\n` +
    `[[step]]\nname = "Integration"\nfeature = "Payments"\nweeks = 3\n`
  const nestedPlan = buildPlan(parseMacroplan(nested), "2026-06-17")
  const mountNested = (expanded: string[] = []) =>
    mount(MacroplanGrid, { props: { plan: nestedPlan, expanded: new Set(expanded) } })
  const names = (w: ReturnType<typeof mountNested>) =>
    w.findAll(".namecell .truncate").map((n) => n.text())

  it("shows a parent collapsed by default, with a disclosure and its child count", () => {
    const w = mountNested()
    expect(names(w)).toEqual(["Ops", "Payments"])
    const button = w.find(".disclosure")
    expect(button.attributes("aria-expanded")).toBe("false")
    expect(button.attributes("aria-label")).toBe("Unfold Payments")
    expect(w.find(".childcount").text()).toBe("(2)")
  })

  it("marks only the rows a toggle reveals as unfolding, never the first render", async () => {
    const w = mountNested(["Payments"])
    expect(w.findAll(".row.unfolding")).toHaveLength(0)
    await w.setProps({ expanded: new Set() })
    expect(w.findAll(".row.unfolding")).toHaveLength(0)
    await w.setProps({ expanded: new Set(["Payments"]) })
    expect(w.findAll(".row.unfolding .truncate").map((n) => n.text())).toEqual([
      "Vendor contract",
      "Integration",
    ])
  })

  it("does not animate rows when the plan itself changes", async () => {
    const w = mountNested()
    await w.setProps({
      plan: buildPlan(parseMacroplan(nested), "2026-06-17"),
      expanded: new Set(["Payments"]),
    })
    expect(w.findAll(".row.unfolding")).toHaveLength(0)
  })

  it("labels a fold toggle by the Step's id, not its bare name", () => {
    const src =
      `[[feature]]\nname = "Payments"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Design"\nfeature = "Payments"\n` +
      `[[step]]\nname = "Mock"\nfeature = "Payments"\nparent = "Design"\nweeks = 1\n`
    const w = mount(MacroplanGrid, {
      props: {
        plan: buildPlan(parseMacroplan(src), "2026-06-17"),
        expanded: new Set(["Payments"]),
      },
    })
    const labels = w.findAll(".disclosure").map((b) => b.attributes("aria-label"))
    expect(labels).toContain("Unfold Payments › Design")
  })

  it("words the out-of-order warning in terms of Steps", () => {
    const src =
      `[[feature]]\nname = "P"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "One"\nfeature = "P"\nweeks = 1\n` +
      `[[step]]\nname = "Two"\nfeature = "P"\nweeks = 1\ndelivered = 2026-06-02\n`
    const w = mount(MacroplanGrid, {
      props: { plan: buildPlan(parseMacroplan(src), "2026-06-17"), expanded: new Set(["P"]) },
    })
    expect(w.html()).toContain("Delivered before an earlier Step in its chain")
  })

  it("keeps two Features' same-named Steps apart, folding only the Feature toggled", () => {
    const src =
      `[[feature]]\nname = "Payments"\nstart = 2026-06-01\n[[feature]]\nname = "Auth"\nstart = 2026-06-01\n` +
      `[[step]]\nname = "Design"\nfeature = "Payments"\nweeks = 1\n` +
      `[[step]]\nname = "Design"\nfeature = "Auth"\nweeks = 1\n`
    const plan = buildPlan(parseMacroplan(src), "2026-06-17")
    const both = mount(MacroplanGrid, { props: { plan, expanded: new Set(["Payments", "Auth"]) } })
    expect(both.findAll(".namecell .truncate").map((n) => n.text())).toEqual([
      "Payments",
      "Design",
      "Auth",
      "Design",
    ])
    const onlyAuth = mount(MacroplanGrid, { props: { plan, expanded: new Set(["Auth"]) } })
    expect(onlyAuth.findAll(".namecell .truncate").map((n) => n.text())).toEqual([
      "Payments",
      "Auth",
      "Design",
    ])
  })

  it("asks to toggle the parent when its disclosure is clicked", async () => {
    const w = mountNested()
    await w.find(".disclosure").trigger("click")
    expect(w.emitted("toggle")).toEqual([["Payments"]])
  })

  it("unfolds children beneath an expanded parent, indented, and respans the gutter", () => {
    const w = mountNested(["Payments"])
    expect(names(w)).toEqual(["Ops", "Payments", "Vendor contract", "Integration"])
    expect(w.findAll(".namecell")[2].attributes("style")).toContain("padding-left: 1.6rem")
    expect(w.find(".areacell").attributes("style")).toContain("grid-row: 2 / span 4")
  })

  it("respans the gutter over only the visible rows when folded", () => {
    expect(mountNested().find(".areacell").attributes("style")).toContain("grid-row: 2 / span 2")
  })

  it("flags a folded parent whose children are in trouble, without lighting its row", () => {
    const troubled = buildPlan(
      parseMacroplan(nested.replace("weeks = 3\n", 'weeks = 3\nstatus = "off-track"\n')),
      "2026-06-17",
    )
    const w = mount(MacroplanGrid, { props: { plan: troubled } })
    const flag = w.find(".namecell .below")
    expect(flag.classes()).toContain("below-off-track")
    expect(flag.attributes("title")).toBe("1 off track below")
    expect(w.findAll(".plan-grid > .row")[1].classes()).not.toContain("row-off-track")
    const open = mount(MacroplanGrid, {
      props: { plan: troubled, expanded: new Set(["Payments"]) },
    })
    expect(open.find(".namecell .below").exists()).toBe(false)
  })

  it("puts no flag on a folded parent whose children are fine", () => {
    expect(mountNested().find(".namecell .below").exists()).toBe(false)
  })

  it("draws a later Forecast as a dashed △, with a dashed bar up to it", () => {
    const w = mountNested(["Payments"])
    expect(w.findAll(".cell .tri-dash").length).toBeGreaterThan(0)
    expect(w.findAll(".cell .glyph").some((g) => g.text() === "◌")).toBe(false)
    expect(w.findAll(".bar.dashed").length).toBeGreaterThan(0)
  })

  it("dashes the bar from the latest estimate's glyph on, not from its Week's edge", () => {
    const w = mountNested(["Payments"])
    const row = w.findAll(".plan-grid > .row").find((r) => r.text().includes("Integration"))!
    const cell = row
      .findAll(".cell")
      .find((c) => c.find(".glyph").exists() && c.find(".glyph").text() === "◯")!
    expect(cell.find(".bar.left:not(.dashed)").exists()).toBe(true)
    expect(cell.find(".bar.right.dashed").exists()).toBe(true)
  })

  it("draws an earlier Forecast as ◌, with nothing dashed", () => {
    const early = nested.replace("delivered = 2026-06-15", "delivered = 2026-06-01")
    const plan = buildPlan(parseMacroplan(early), "2026-06-03")
    const w = mount(MacroplanGrid, { props: { plan, expanded: new Set(["Payments"]) } })
    expect(w.findAll(".cell .glyph").some((g) => g.text() === "◌")).toBe(true)
    expect(w.findAll(".cell .tri-dash").length).toBe(0)
    expect(w.findAll(".bar.dashed").length).toBe(0)
  })
})

describe("MacroplanGrid — one-week bar", () => {
  const source = `[[feature]]
name = "Quick"
start = 2026-06-01
original = 2026-06-01
`
  const w = mount(MacroplanGrid, {
    props: { plan: buildPlan(parseMacroplan(source), "2026-06-03") },
  })

  it("draws a short ┣━ stub before the glyph when start and end share a week", () => {
    const cell = w.findAll(".cell").find((c) => c.find(".glyph").exists())!
    expect(cell.find(".riser.stub").exists()).toBe(true)
    expect(cell.find(".bar.stub").exists()).toBe(true)
  })
})

describe("MacroplanGrid — Breaks", () => {
  const source = `[[feature]]
name = "X"
start = 2026-06-01
original = 2026-06-29

[[break]]
name = "Offsite"
from = 2026-06-15
to = 2026-06-22
`
  const offPlan = buildPlan(parseMacroplan(source), "2026-06-17")
  const w = mount(MacroplanGrid, { props: { plan: offPlan } })

  it("hatches every cell of the Break weeks, header included", () => {
    expect(w.findAll(".hcell.col-off")).toHaveLength(2)
    expect(w.findAll(".cell.col-off")).toHaveLength(2) // one row × two weeks
  })

  it("keeps the now tint on a Break week", () => {
    expect(w.find(".cell.col-now.col-off").exists()).toBe(true)
  })

  it("labels the period once, above its first week, and lists it in the legend", () => {
    const flags = w.findAll(".off-flag")
    expect(flags).toHaveLength(1)
    expect(flags[0].text()).toContain("Offsite")
    expect(w.find(".legend").text()).toContain("break")
  })

  it("shows no legend entry when the plan has no Breaks", () => {
    expect(mountGrid().find(".legend").text()).not.toContain("break")
  })
})

describe("MacroplanGrid — reading on a phone", () => {
  it("asks to inspect a Feature when its name is tapped", async () => {
    const w = mountGrid()
    await w.findAll(".namebtn")[3].trigger("click")
    expect(w.emitted("inspect")).toEqual([["Search"]])
  })

  it("opens a milestone flag to name its unmet Features, no hover needed", () => {
    const w = mountGrid()
    const flag = w.findAll("button.ms-flag").find((f) => f.text().includes("MVP go-live"))!
    const pop = w.find(`#${flag.attributes("popovertarget")}`)
    expect(pop.attributes("popover")).toBeDefined()
    expect(pop.text()).toContain("Unmet")
    expect(pop.text()).toContain("Dashboard")
  })

  it("narrows its columns when compact", () => {
    const w = mount(MacroplanGrid, { props: { plan, compact: true } })
    expect(w.find(".macroplan").classes()).toContain("compact")
    expect(mountGrid().find(".macroplan").classes()).not.toContain("compact")
  })

  it("widens the Feature column to fit its longest name, up to a cap", () => {
    const nameW = (src: string, compact = false) => {
      const p = buildPlan(parseMacroplan(src), "2026-06-17")
      const w = mount(MacroplanGrid, { props: { plan: p, compact } })
      return (w.find(".macroplan").element as HTMLElement).style.getPropertyValue("--name-w")
    }
    const feature = (name: string) =>
      `[[feature]]\nname = "${name}"\nstart = 2026-06-01\noriginal = 2026-06-15\n`
    const short = nameW(feature("Auth"))
    const long = nameW(feature("Retail · incrémentation des compteurs"))
    const huge = nameW(feature("x".repeat(200)))
    expect(short).toBe("16rem")
    expect(parseFloat(long)).toBeGreaterThan(16)
    expect(parseFloat(long)).toBeLessThan(30)
    expect(huge).toBe("30rem")
    expect(nameW(feature("x".repeat(200)), true)).toBe("9rem")
  })

  it("never widens the Feature column past the room left in view", async () => {
    const src = `[[feature]]\nname = "${"x".repeat(200)}"\nstart = 2026-06-01\noriginal = 2026-06-15\n`
    const p = buildPlan(parseMacroplan(src), "2026-06-17") // 3 Weeks: 10.5rem
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    )
    const clientWidth = vi.spyOn(HTMLElement.prototype, "clientWidth", "get")
    const nameW = async (px: number) => {
      clientWidth.mockReturnValue(px)
      const w = mount(MacroplanGrid, { props: { plan: p } })
      await w.vm.$nextTick()
      const style = (w.find(".macroplan").element as HTMLElement).style
      return [style.getPropertyValue("--name-w"), style.getPropertyValue("--name-fit")]
    }
    try {
      // 37.5 − 10.5 Weeks − 9 Status; the export still gets the full fit
      expect(await nameW(600)).toEqual(["18rem", "30rem"])
      expect(await nameW(400)).toEqual(["16rem", "30rem"]) // no room to spare: the floor holds
    } finally {
      clientWidth.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it("scrolls the now week into view, one past week before it", () => {
    const w = mount(MacroplanGrid, { props: { plan }, attachTo: document.body })
    const now = plan.weeks.indexOf(plan.nowWeek)
    expect((w.find(".macroplan").element as HTMLElement).scrollLeft).toBe((now - 1) * 56)
    w.unmount()
  })
})

describe("MacroplanGrid zoom", () => {
  it("scales the grid by its zoom", () => {
    const w = mount(MacroplanGrid, { props: { plan, zoom: 1.3 } })
    expect(w.find(".macroplan").attributes("style")).toContain("zoom: 1.3")
  })

  it("sets no zoom at 100%", () => {
    expect(mountGrid().find(".macroplan").attributes("style")).not.toContain("zoom")
  })
})

describe("MacroplanGrid presence", () => {
  const ada = {
    clientId: 1,
    name: "Ada Lovelace",
    email: "ada@sezane.com",
    color: "#b91c1c",
    picture: null,
    block: "Payments",
  }

  it("shows a name chip on the row a Colleague is editing", () => {
    const w = mount(MacroplanGrid, {
      props: { plan, presence: new Map([["Payments", [ada]]]) },
    })
    const chips = w.findAll(".presence-chip")
    expect(chips).toHaveLength(1)
    expect(chips[0].text()).toBe("Ada")
    expect(chips[0].attributes("title")).toBe("Ada Lovelace is editing Payments")
    expect(chips[0].attributes("style")).toContain("background-color: #b91c1c")
    expect(chips[0].attributes("style")).toContain("color: #ffffff")
    const row = w.findAll(".row").find((r) => r.find(".namebtn").text() === "Payments")!
    expect(row.find(".presence-chip").exists()).toBe(true)
  })

  it("puts a photo before the name when the Colleague has one", () => {
    const face = "https://lh3.googleusercontent.com/a/ada=s96-c"
    const w = mount(MacroplanGrid, {
      props: { plan, presence: new Map([["Payments", [{ ...ada, picture: face }]]]) },
    })
    const chip = w.find(".presence-chip")
    expect(chip.find("img").attributes("src")).toBe(face)
    expect(chip.text()).toBe("Ada")
  })

  it("shows no chip without presence", () => {
    expect(mountGrid().find(".presence-chip").exists()).toBe(false)
  })
})

describe("MacroplanGrid in French", () => {
  it("speaks French: header, Status chips, week labels and legend", () => {
    chooseLocale("fr")
    try {
      const w = mountGrid()
      expect(w.find(".learnhead").text()).toBe("Statut / Apprentissage")
      const chips = w.findAll(".learncell .chip").map((c) => c.text())
      expect(chips).toEqual(["appris", "appris", "hors trajectoire", "à risque", "en bonne voie"])
      expect(w.text()).toContain("15 juin")
      expect(w.find(".wkhead").classes()).toContain("two-line")
      expect(w.find(".badge-now").text()).toBe("auj.")
      expect(w.find(".legend").text()).toContain("estimation initiale")
    } finally {
      chooseLocale(null)
    }
  })
})
