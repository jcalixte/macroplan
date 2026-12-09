<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, useId, watch } from "vue"
import type { Plan, FeatureRow, MarkerKind } from "../model/types"
import { GLYPH, MARKER_CLASS, TONE_TEXT, TONE_CHIP, chipClass } from "./glyphs"
import { rowTone as tone, trouble, rowState, slipCause, type Tone } from "../model/status"
import { troubleBelow, visibleRows } from "../model/plan"
import { weekLabel, type WeekId } from "../model/week"
import { firstName, textOn } from "../library/presenceView"
import PersonFace from "./PersonFace.vue"
import { t, locale } from "../i18n"
import type { Person } from "../library/presenceView"

// `compact` narrows the name and Week columns for a phone, where a 16rem name
// column would leave room for four Weeks.
const props = withDefaults(
  defineProps<{
    plan: Plan
    expanded?: ReadonlySet<string>
    compact?: boolean
    zoom?: number
    /** Colleagues per row id; absent in a private Library. */
    presence?: Map<string, Person[]>
  }>(),
  { expanded: () => new Set<string>(), compact: false, zoom: 1 },
)
const emit = defineEmits<{
  toggle: [name: string]
  inspect: [name: string]
}>()

// The rows and Area bands actually drawn: folded parents hide their subtree,
// and band spans are recounted over what is shown (F11).
const shown = computed(() => visibleRows(props.plan, props.expanded))

// Rows a fold toggle just revealed: they fade down out of their parent. Only
// a toggle on the same plan counts, so a first render, a plan switch or an
// edit in the source draws its rows at once.
const unfolding = ref<ReadonlySet<string>>(new Set())
watch(
  () => [props.plan, props.expanded] as const,
  ([plan, open], [prevPlan, prevOpen]) => {
    const revealed = new Set<string>()
    if (plan === prevPlan) {
      const rows = visibleRows(plan, open).rows
      rows.forEach((r, i) => {
        if (!open.has(r.id) || prevOpen.has(r.id)) return
        for (let j = i + 1; j < rows.length && rows[j].depth > r.depth; j++)
          revealed.add(rows[j].id)
      })
    }
    unfolding.value = revealed
  },
)

// Row indexes that open a band after the first: the frontier is ruled across
// the whole grid there, not just in the gutter, so a reader 20 Weeks to the
// right still sees where one Area hands over to the next.
const bandStarts = computed(
  () => new Set(shown.value.bands.map((b) => b.start).filter((i) => i > 0)),
)

// When two markers land on the same week, the higher rank owns the cell.
const RANK: Record<MarkerKind, number> = {
  "delivered-late": 3,
  "delivered-on-time": 3,
  reestimate: 2,
  original: 1,
  forecast: 0,
}
const TONE_BORDER: Record<Tone, string> = {
  success: "border-ink-success",
  warning: "border-ink-warning",
  error: "border-ink-error",
  neutral: "border-primary",
}

// Layout constants (must match the CSS vars --name-w / --wk / --area-w) for
// stacking math. Grid column 1 is the Area gutter, 2 the Feature name, then
// one column per Week — so a Week's 1-based column is its index + 3.
// The name column fits the longest row's name (folded rows too, so unfolding
// never shifts the Weeks), from NAME_MIN up to NAME_MAX, and never wider than
// the room the Weeks and the Status column leave in view: a long name must not
// cost a horizontal scrollbar. A phone keeps 9rem.
const NAME_MIN = 16
const NAME_MAX = 30
const STATUS_MIN = 9 // the Status column's minmax() floor in gridStyle
const NAME_CHAR = 0.48 // Fira Code's 0.6em advance at the 0.8rem name size
const COUNT_CHAR = 0.45 // … at the 0.75rem child count
// Tone border, padding (one rem per indent step), name, then the disclosure,
// child count and trouble dot of a row with Steps, plus slack for a fallback font.
const nameRem = (row: FeatureRow) =>
  0.25 +
  1.2 +
  row.depth +
  [...row.name].length * NAME_CHAR +
  (row.childCount ? 2.2 + (String(row.childCount).length + 2) * COUNT_CHAR : 0) +
  0.5
// The scroller's width in its own unzoomed px; null until measured.
const viewW = ref<number | null>(null)
// The width the longest name asks for, before the room in view caps it. An
// exported image has no scrollbar to spare, so it takes this one.
const nameFit = computed(() =>
  props.compact
    ? 9
    : Math.max(
        NAME_MIN,
        Math.min(NAME_MAX, Math.ceil(Math.max(0, ...props.plan.rows.map(nameRem)))),
      ),
)
const nameW = computed(() => {
  if (props.compact) return 9
  const room =
    viewW.value == null
      ? Infinity
      : Math.floor(
          viewW.value / 16 - areaRem.value - weeks.value.length * (WK.value / 16) - STATUS_MIN,
        )
  return Math.max(NAME_MIN, Math.min(nameFit.value, room))
})
const NAME_W = computed(() => nameW.value * 16)
const WK = computed(() => (props.compact ? 2.75 : 3.5) * 16)
const WEEK_COL_1 = 3 // grid column of the first Week
const BAND_CHAR = 6.6 // ≈ Fira Code advance (px) at the band font size

const weeks = computed(() => props.plan.weeks)

// The gutter collapses to zero width when nothing is grouped, so an Area-less
// plan spends no room on it. The column always exists, so column math is
// unconditional — only its width changes.
// The gutter's height floor, in characters: the longer line of the label's
// best split between words onto two lines, which the 2rem gutter holds. Capped
// so a one-word essay cannot stretch a row too far; a label still too long for
// two lines then widens the gutter (see areaLines).
const twoLineChars = (area: string) => {
  const words = area.trim().split(/\s+/)
  let best = area.trim().length
  for (let i = 1; i < words.length; i++) {
    const longer = Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length)
    best = Math.min(best, longer)
  }
  return Math.min(14, best)
}
// Lines a label wraps onto at its floor, filled word by word. Past MAX_AREA_LINES
// the label is clipped and its title tooltip carries the rest.
const MAX_AREA_LINES = 3
const areaLines = (area: string) => {
  const ch = twoLineChars(area)
  let lines = 1
  let used = 0
  for (const word of area.trim().split(/\s+/)) {
    if (used && used + 1 + word.length > ch) {
      lines++
      used = word.length
    } else used += (used && 1) + word.length
  }
  return Math.min(MAX_AREA_LINES, lines)
}
const hasAreas = computed(() => props.plan.bands.some((b) => b.area != null))
// 2rem holds two lines of the label (0.6875rem × 1.15 line-height each); every
// further line adds 0.8rem.
const areaRem = computed(() => {
  if (!hasAreas.value) return 0
  const lines = Math.max(2, ...props.plan.bands.map((b) => (b.area ? areaLines(b.area) : 0)))
  return 2 + (lines - 2) * 0.8
})
// CSS zoom scales the whole grid at once, so BAND_CHAR's px flag packing and
// the scroll-to-now math (in the root's own unzoomed px) stay right.
const rootStyle = computed(() => ({
  "--area-w": `${areaRem.value}rem`,
  "--name-w": `${nameW.value}rem`,
  "--name-fit": `${nameFit.value}rem`,
  ...(props.zoom !== 1 && { zoom: String(props.zoom) }),
}))
const leadW = computed(() => areaRem.value * 16 + NAME_W.value)

const gridStyle = computed(() => ({
  gridTemplateColumns: `var(--area-w) var(--name-w) repeat(${weeks.value.length}, var(--wk)) minmax(9rem, 1fr)`,
}))

// Status never rolls up, but a folded parent must not hide trouble: it carries
// a dot in the worst descendant's colour. Unfolded, the children speak for
// themselves.
const below = computed(() => troubleBelow(props.plan.rows))

function hiddenTrouble(row: FeatureRow) {
  if (props.expanded.has(row.id)) return undefined
  const b = below.value.get(row.id)
  return b && { ...b, label: t.value.status.below(b.count, b.level) }
}

// Each Status / Problem / Countermeasure / Learning cell opens a popover with its full
// text, anchored to the cell. The ids are per grid instance, not global.
const uid = useId()
const popId = (ri: number) => `${uid}-status-${ri}`
const anchor = (ri: number) => `--status-${ri}`

function markerAt(row: FeatureRow, w: WeekId): MarkerKind | null {
  let best: MarkerKind | null = null
  for (const m of row.markers) {
    if (m.week === w && (best === null || RANK[m.kind] > RANK[best])) best = m.kind
  }
  return best
}

type Line = "none" | "right" | "left" | "full"

interface Cell {
  // the bar's pieces within this cell: center→right, left→center, or full
  // width, each dashed once past the latest estimate, up to the Forecast. The
  // latest estimate's Week splits at its glyph: solid in, dashed out.
  segs: { line: Exclude<Line, "none">; dashed: boolean }[]
  dashed: boolean // the whole Week is past the latest estimate
  isStart: boolean
  // the start week also holds a glyph (a one-week bar, say): its halo would
  // hide the riser, so the riser steps left of it with a short line in
  stub: boolean
  glyph: string
  glyphCls: string
  slipForecast: boolean // a Forecast after the latest estimate: a dashed △, not ◌
  // a dotted leader from the bar's end to the Status column: "full" in the
  // empty Weeks after the bar, "right" from the last glyph out
  lead: "none" | "right" | "full"
}

// rows × weeks render matrix, computed once.
const matrix = computed<Cell[][]>(() =>
  shown.value.rows.map((row) =>
    weeks.value.map((w) => {
      const m = markerAt(row, w)
      const inBar = w >= row.startWeek && w <= row.barEndWeek
      let line: Line = "none"
      if (inBar) {
        const isStart = w === row.startWeek
        const isEnd = w === row.barEndWeek
        line = isStart && isEnd ? "none" : isStart ? "right" : isEnd ? "left" : "full"
      }
      const dashed =
        row.committedEndWeek != null &&
        row.forecastWeek != null &&
        w > row.committedEndWeek &&
        w <= row.forecastWeek
      const splits = row.forecastWeek != null && w === row.committedEndWeek && w < row.forecastWeek
      const segs: Cell["segs"] =
        line === "none"
          ? []
          : splits && line === "full"
            ? [
                { line: "left", dashed: false },
                { line: "right", dashed: true },
              ]
            : [{ line, dashed: dashed || (splits && line === "right") }]
      const isStart = inBar && w === row.startWeek
      return {
        segs,
        dashed,
        isStart,
        stub: isStart && m != null,
        glyph: m ? GLYPH[m] : "",
        glyphCls: m ? MARKER_CLASS[m] : "",
        slipForecast: m === "forecast" && w === row.forecastWeek,
        lead: w > row.barEndWeek ? "full" : w === row.barEndWeek ? "right" : "none",
      }
    }),
  ),
)

/** The Break covering a week, if any — the first one authored wins. */
function offAt(w: WeekId) {
  return props.plan.breaks.find((u) => w >= u.from && w <= u.to)
}

// Per-week column metadata for the header + the now / milestone / off column rules.
const cols = computed(() =>
  weeks.value.map((w) => ({
    w,
    label: weekLabel(w, locale.value),
    isNow: props.plan.nowInRange && w === props.plan.nowWeek,
    isMilestone: props.plan.milestones.some((m) => m.week === w),
    off: offAt(w)?.name,
  })),
)

// A label too wide for one line of a Week column ("15 juil.") stacks the day
// over the month in every column, so the header keeps one height and rhythm.
const stackLabels = computed(() => cols.value.some((c) => c.label.length > 6))

// Hatching is a background image and the now tint a background colour, so a
// week that is both "now" and off shows both.
function colClass(i: number): string[] {
  const c = cols.value[i]
  const cls: string[] = []
  if (c.isNow) cls.push("col-now")
  else if (c.isMilestone) cls.push("col-ms")
  if (c.off != null) cls.push("col-off")
  return cls
}

interface FlagItem {
  kind: "milestone" | "off"
  name: string
  unmet: string[]
  col: number // 1-based grid column
  text: string
  title: string
  detail: string // what the flag's popover says beneath its name
}

// Label flags above the axis — milestones and Breaks — greedily
// stacked onto extra rows so labels in nearby weeks never overlap.
const milestoneFlags = computed(() => {
  const ms: FlagItem[] = props.plan.milestones.map((m) => ({
    kind: "milestone",
    name: m.name,
    unmet: m.unmet,
    col: weeks.value.indexOf(m.week) + WEEK_COL_1,
    text: `◆ ${m.name}` + (m.unmet.length ? ` · ${t.value.grid.unmet(m.unmet.length)}` : ""),
    title: m.unmet.length
      ? t.value.grid.unmetTitle(m.name, m.unmet.join(", "))
      : t.value.grid.allMetTitle(m.name),
    detail: "",
  }))
  // An off period is flagged at its first visible week, so one that began
  // before the plan's span is still labelled.
  const off: FlagItem[] = props.plan.breaks.flatMap((u) => {
    const i = weeks.value.findIndex((w) => w >= u.from && w <= u.to)
    if (i < 0) return []
    const label = (w: WeekId) => weekLabel(w, locale.value)
    const span = u.from === u.to ? label(u.from) : `${label(u.from)} – ${label(u.to)}`
    return [
      {
        kind: "off" as const,
        name: u.name,
        unmet: [],
        col: i + WEEK_COL_1,
        text: `▨ ${u.name}`,
        title: t.value.grid.breakTitle(u.name, span),
        detail: t.value.grid.breakDetail(span),
      },
    ]
  })
  const items = [...ms, ...off].filter((x) => x.col >= WEEK_COL_1).sort((a, b) => a.col - b.col)
  const rowEnd: number[] = [] // px x-extent of the last flag placed in each row
  return items.map((x) => {
    const startX = leadW.value + (x.col - WEEK_COL_1) * WK.value
    const width = x.text.length * BAND_CHAR + 14
    let row = 0
    while (row < rowEnd.length && rowEnd[row] > startX - 6) row++
    rowEnd[row] = startX + width
    return { ...x, row: row + 1 }
  })
})
const flagPopId = (i: number) => `${uid}-flag-${i}`
const flagAnchor = (i: number) => `--flag-${i}`

// Open on the current Week, one past Week before it, when it would otherwise
// sit off to the right: a reader's first question is "where are we now?". The
// grid remounts per plan, so this runs once per plan, never while typing.
const root = ref<HTMLElement>()
let resize: ResizeObserver | undefined
onMounted(() => {
  const el = root.value
  if (el && typeof ResizeObserver !== "undefined") {
    const measure = () => (viewW.value = el.clientWidth || null)
    measure()
    resize = new ResizeObserver(measure)
    resize.observe(el)
  }
})
onBeforeUnmount(() => resize?.disconnect())
onMounted(() => {
  const el = root.value
  const now = weeks.value.indexOf(props.plan.nowWeek)
  if (!el || !props.plan.nowInRange || now < 1) return
  const visible = el.clientWidth - leadW.value
  if ((now + 1) * WK.value > visible) el.scrollLeft = (now - 1) * WK.value
})

const bandRows = computed(() => milestoneFlags.value.reduce((n, f) => Math.max(n, f.row), 0))
const bandStyle = computed(() => ({
  gridTemplateColumns: `var(--area-w) var(--name-w) repeat(${weeks.value.length}, var(--wk))`,
  gridTemplateRows: `repeat(${bandRows.value}, 1.15rem)`,
}))
</script>

<template>
  <div
    ref="root"
    class="macroplan overflow-auto rounded-box border border-base-300 bg-base-100"
    :class="{ compact }"
    :style="rootStyle"
  >
    <!-- milestone band: stacked label flags with leader lines down to the axis -->
    <div v-if="milestoneFlags.length" class="ms-band" :style="bandStyle">
      <template v-for="(f, fi) in milestoneFlags" :key="f.kind + '-' + f.name + '-' + f.col">
        <i
          v-if="f.kind === 'milestone'"
          class="ms-lead"
          :style="{ gridColumn: f.col, gridRow: f.row + ' / -1' }"
        />
        <!-- A button, not a hover title: on a phone a tap is the only way to
             learn which Features a Milestone is still waiting on. -->
        <button
          type="button"
          class="ms-flag"
          :class="{ 'off-flag': f.kind === 'off' }"
          :style="{ gridColumn: f.col, gridRow: f.row, anchorName: flagAnchor(fi) }"
          :title="f.title"
          :popovertarget="flagPopId(fi)"
        >
          <span v-if="f.kind === 'off'" class="off-icon">▨</span>
          <span v-else class="ms-dia">◆</span> {{ f.name
          }}<span v-if="f.unmet.length" class="ms-unmet">
            · {{ t.grid.unmet(f.unmet.length) }}</span
          >
        </button>
        <div
          :id="flagPopId(fi)"
          popover
          class="cellpop"
          :style="{ positionAnchor: flagAnchor(fi) }"
        >
          <p class="popname">{{ f.name }}</p>
          <dl v-if="f.kind === 'milestone'">
            <template v-if="f.unmet.length">
              <dt>{{ t.grid.unmetHeading }}</dt>
              <dd>{{ f.unmet.join(", ") }}</dd>
            </template>
            <dd v-else>{{ t.grid.allMet }}</dd>
          </dl>
          <p v-else>{{ f.detail }}</p>
        </div>
      </template>
    </div>

    <div class="plan-grid" :style="gridStyle">
      <!-- header row -->
      <div class="hcell areacorner"></div>
      <div class="hcell corner">{{ t.grid.feature }}</div>
      <div
        v-for="(c, ci) in cols"
        :key="'h-' + c.w"
        class="hcell wkhead"
        :class="[colClass(ci), { 'now-head': c.isNow, 'two-line': stackLabels }]"
        :title="c.off ? t.grid.weekBreak(c.off) : undefined"
      >
        <span class="wklabel">{{ c.label }}</span>
        <abbr v-if="c.isNow" class="badge-now" :title="t.grid.nowFull">{{ t.grid.now }}</abbr>
      </div>
      <div class="hcell learnhead">{{ t.grid.statusLearning }}</div>

      <!-- Area gutter: one cell per band, spanning its Features. Explicitly
           placed, so the auto-flowed feature rows below skip column 1. -->
      <div
        v-for="b in shown.bands"
        :key="'band-' + b.start"
        class="areacell"
        :class="{ 'band-start': bandStarts.has(b.start) }"
        :style="{
          gridRow: `${b.start + 2} / span ${b.span}`,
          ...(b.area && { '--area-ch': twoLineChars(b.area) }),
        }"
      >
        <span v-if="b.area" class="arealabel" :title="b.area">
          <span class="arealabel-text">{{ b.area }}</span>
        </span>
      </div>

      <!-- feature rows -->
      <!-- display: contents keeps the cells on the grid; the wrapper only
           exists so hovering any cell can tint the whole row -->
      <div
        v-for="(row, ri) in shown.rows"
        :key="row.id"
        class="row"
        :class="[
          trouble(row) && `row-${trouble(row)}`,
          { 'band-start': bandStarts.has(ri), unfolding: unfolding.has(row.id) },
        ]"
      >
        <div
          class="namecell border-l-4"
          :class="TONE_BORDER[tone(row)]"
          :style="{ paddingLeft: `${0.6 + row.depth}rem` }"
        >
          <button
            v-if="row.childCount"
            type="button"
            class="disclosure"
            :aria-expanded="expanded.has(row.id)"
            :aria-label="expanded.has(row.id) ? t.grid.fold(row.id) : t.grid.unfold(row.id)"
            @click="emit('toggle', row.id)"
          >
            <span class="chevron" aria-hidden="true">▸</span>
          </button>
          <button
            type="button"
            class="namebtn truncate"
            :title="row.name"
            aria-haspopup="dialog"
            @click="emit('inspect', row.id)"
          >
            {{ row.name }}
          </button>
          <span
            v-for="p in presence?.get(row.id)"
            :key="p.clientId"
            class="presence-chip"
            :title="t.grid.editing(p.name, row.id)"
            :style="{ backgroundColor: p.color, color: textOn(p.color) }"
            ><PersonFace v-if="p.picture" :picture="p.picture" class="chip-face" />{{
              firstName(p.name)
            }}</span
          >
          <span v-if="row.childCount" class="childcount">({{ row.childCount }})</span>
          <span
            v-if="hiddenTrouble(row)"
            class="below"
            :class="`below-${hiddenTrouble(row)!.level}`"
            role="img"
            :title="hiddenTrouble(row)!.label"
            :aria-label="hiddenTrouble(row)!.label"
          ></span>
          <span
            v-if="row.outOfOrder"
            class="out-of-order text-ink-warning"
            :title="t.status.outOfOrder"
            >⚠</span
          >
        </div>
        <div
          v-for="(cell, ci) in matrix[ri]"
          :key="row.id + '-' + ci"
          class="cell"
          :class="colClass(ci)"
        >
          <i
            v-for="seg in cell.segs"
            :key="seg.line"
            class="bar"
            :class="[seg.line, TONE_TEXT[tone(row)], { dashed: seg.dashed }]"
          ></i>
          <i
            v-if="cell.lead !== 'none'"
            class="lead"
            :class="[cell.lead, TONE_TEXT[tone(row)]]"
          ></i>
          <i
            v-if="cell.stub"
            class="bar stub"
            :class="[TONE_TEXT[tone(row)], { dashed: cell.dashed }]"
          ></i>
          <i
            v-if="cell.isStart"
            class="riser"
            :class="[TONE_TEXT[tone(row)], { stub: cell.stub }]"
          ></i>
          <span v-if="cell.slipForecast" class="glyph" :class="cell.glyphCls"
            ><svg class="tri-dash" viewBox="0 0 12 12" role="img" :aria-label="t.grid.forecastSlip">
              <path d="M6 1.6 L11 10.4 H1 Z" /></svg
          ></span>
          <span v-else-if="cell.glyph" class="glyph" :class="cell.glyphCls">{{ cell.glyph }}</span>
        </div>
        <div class="learncell">
          <template v-if="row.delivered">
            <template v-if="row.learning">
              <span class="chip" :class="TONE_CHIP[tone(row)]">{{ t.grid.learned }}</span>
              <button
                type="button"
                class="celltext"
                :popovertarget="popId(ri)"
                :style="{ anchorName: anchor(ri) }"
              >
                <span class="clamp">{{ row.learning }}</span>
              </button>
              <div :id="popId(ri)" popover class="cellpop" :style="{ positionAnchor: anchor(ri) }">
                <p class="popname">{{ row.name }}</p>
                <dl>
                  <dt>{{ t.status.fields.learning }}</dt>
                  <dd>{{ row.learning }}</dd>
                </dl>
              </div>
            </template>
            <span v-else class="muted">{{ t.status.state(rowState(row)) }}</span>
          </template>
          <template v-else>
            <span class="chip" :class="chipClass(row)">{{ t.status.state(rowState(row)) }}</span>
            <span v-if="slipCause(row)" class="muted cause">{{
              t.status.cause(slipCause(row)!)
            }}</span>
            <template v-if="trouble(row) && (row.problem || row.countermeasure)">
              <button
                type="button"
                class="celltext trouble"
                :popovertarget="popId(ri)"
                :style="{ anchorName: anchor(ri) }"
              >
                <span v-if="row.problem" class="problem clamp">{{ row.problem }}</span>
                <span v-if="row.countermeasure" class="cm-line">
                  <span class="arrow" aria-hidden="true">→</span>
                  <span class="countermeasure clamp">{{ row.countermeasure }}</span>
                </span>
              </button>
              <div :id="popId(ri)" popover class="cellpop" :style="{ positionAnchor: anchor(ri) }">
                <p class="popname">
                  {{ row.name }} <span class="popstatus">{{ t.status.state(rowState(row)) }}</span>
                </p>
                <dl>
                  <dt>{{ t.status.fields.problem }}</dt>
                  <dd :class="{ muted: !row.problem }">
                    {{ row.problem ?? t.status.fields.notStated }}
                  </dd>
                  <dt>{{ t.status.fields.countermeasure }}</dt>
                  <dd :class="{ muted: !row.countermeasure }">
                    {{ row.countermeasure ?? t.status.fields.noneYet }}
                  </dd>
                </dl>
              </div>
            </template>
          </template>
        </div>
      </div>
    </div>
  </div>

  <!-- legend -->
  <div class="legend">
    <span><b class="text-base-content/60">◯</b> {{ t.grid.legend.original }}</span>
    <span><b class="text-ink-warning">△</b> {{ t.grid.legend.reestimate }}</span>
    <span><b class="text-ink-success">◉</b> {{ t.grid.legend.onTime }}</span>
    <span><b class="text-ink-error">▲</b> {{ t.grid.legend.late }}</span>
    <span
      ><b class="text-base-content/50"
        ><svg class="tri-dash" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M6 1.6 L11 10.4 H1 Z" /></svg></b
      ><b class="dash-swatch"></b> {{ t.grid.legend.forecastSlip }}</span
    >
    <span><b class="text-base-content/50">◌</b> {{ t.grid.legend.forecastEarlier }}</span>
    <span><b>┣━</b> {{ t.grid.legend.featureBar }}</span>
    <span><b class="ms-dia">◆</b> {{ t.grid.legend.milestone }}</span>
    <span><b class="now-swatch"></b> {{ t.grid.legend.today }}</span>
    <span v-if="plan.breaks.length"><b class="off-swatch"></b> {{ t.grid.legend.break }}</span>
    <span
      ><b class="chip chip-fill chip-off-track">{{ t.status.level["off-track"] }}</b>
      {{ t.grid.legend.noCountermeasure }}</span
    >
    <span
      ><b class="chip chip-fill chip-at-risk">{{ t.status.level["at-risk"] }}</b>
      {{ t.grid.legend.countermeasureSet }}</span
    >
    <span v-if="plan.rows.some((r) => slipCause(r))"
      ><b class="chip text-ink-warning chip-slip">{{ t.grid.legend.slipping }}</b>
      {{ t.grid.legend.slippingNote }}</span
    >
    <span v-if="plan.rows.some((r) => r.childCount)"
      ><b class="below below-off-track legend-below"></b> {{ t.grid.legend.troubleInside }}</span
    >
    <span
      ><i class="legend-problem">{{ t.grid.legend.problem }}</i> <b>→</b>
      {{ t.grid.legend.countermeasure }}</span
    >
  </div>
</template>

<style scoped>
.macroplan {
  --name-w: 16rem; /* set inline: fits the longest name, 16rem to 30rem */
  --wk: 3.5rem;
  /* how far a stub riser sits left of centre: just clear of a glyph's halo */
  --stub: 1.05rem;
  --area-w: 0rem; /* set inline: 2rem or more once any Feature has an Area */
}
/* A phone: NAME_W / WK in the script follow these. 2.75rem keeps a Week a
   44px column; 9rem still fits a two-word name. */
.macroplan.compact {
  --name-w: 9rem;
  --wk: 2.75rem;
}
.plan-grid {
  display: grid;
  width: max-content;
  min-width: 100%;
  font-variant-ligatures: none;
}

/* ── Milestone band ───────────────────────────────────────────────── */
.ms-band {
  display: grid;
  width: max-content;
  min-width: 100%;
  padding-top: 0.35rem;
  font-variant-ligatures: none;
}
.ms-flag {
  align-self: center;
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  font-family: inherit;
  text-align: start;
  cursor: pointer;
  white-space: nowrap;
  overflow: visible;
  font-size: 0.6875rem; /* 11px: BAND_CHAR is Fira Code's 0.6em advance at this size */
  font-weight: 600;
  line-height: 1;
  color: var(--color-base-content);
  z-index: 1;
}
.ms-dia {
  color: color-mix(in oklab, var(--color-base-content) 55%, var(--color-base-100));
}
.ms-unmet {
  color: var(--color-ink-error); /* unmet required features = a problem = red */
  font-weight: 700;
}
.ms-lead {
  justify-self: start;
  width: 0;
  border-left: 2px dashed color-mix(in oklab, var(--color-base-content) 30%, var(--color-base-100));
  pointer-events: none;
}

.hcell {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--color-base-200);
  border-bottom: 1px solid var(--color-base-300);
  padding: 0.4rem 0.5rem;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
}
.corner {
  left: var(--area-w);
  z-index: 30;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
}
.wkhead {
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.15;
  padding-inline: 0.15rem;
}
.wklabel {
  font-variant-numeric: tabular-nums;
}
/* "Oct 05" is wider than a compact Week: month over day instead. */
.compact .wkhead {
  white-space: normal;
  text-align: center;
}
/* Day over month, when a language's labels outgrow a Week ("15 juil."). */
.two-line .wklabel {
  width: min-content;
  white-space: normal;
  text-align: center;
}
.now-head {
  color: var(--color-primary);
}
.badge-now {
  text-decoration: none;
  font-size: 0.6875rem;
  font-weight: 700;
  color: var(--color-primary);
}
.learnhead {
  text-align: left;
}

/* ── Area gutter ──────────────────────────────────────────────────── */
.areacell {
  grid-column: 1;
  position: sticky;
  left: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  /* Size containment keeps the label from stretching its rows: a one-Feature
     Area's row would grow to the label's full length. The floor is the longer
     line of the label's best two-line split (--area-ch, set inline; Fira Code
     is monospace, so 1ch per letter plus its tracking): the gutter's width
     holds two lines, so the label never needs a third or a mid-word break.
     One spare character absorbs sub-pixel rounding and the bold weight's
     overhang, which otherwise clip the last letter. An unlabelled band has no
     floor and leaves its rows alone. */
  contain: size;
  font-size: 0.6875rem;
  letter-spacing: 0.03em;
  min-height: calc((var(--area-ch, 0) + 1) * (1ch + 0.03em) + 0.75rem);
  padding-block: 0.375rem;
  background: var(--color-base-200);
  border-right: 1px solid var(--color-base-300);
}
/* Area frontier: one 2px rule from the gutter's edge to the Status column, so
   the hand-over between Areas reads at any scroll position, not only beside
   the label. A border (not a shadow) so the gutter and row rules sit on the
   same pixel row. The row hairlines stay base-200: the frontier must outrank
   them. 45% base-content, measured: light 3.31:1 on base-100 / 3.12:1 on the
   base-200 gutter, dark 3.69 / 3.91 — a UI rule's 3:1 on both. */
.macroplan {
  --frontier: 2px solid color-mix(in oklab, var(--color-base-content) 45%, var(--color-base-100));
}
.areacell.band-start,
.band-start > .namecell,
.band-start > .cell,
.band-start > .learncell {
  border-top: var(--frontier);
}
/* Reads bottom-to-top, like a chart's Y-axis label — the one dimension a band
   has room in. Wraps between words, then clips (with a title tooltip). */
.arealabel {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  font-weight: 700;
  color: color-mix(in oklab, var(--color-base-content) 70%, var(--color-base-100));
}
.arealabel-text {
  display: inline-block;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  max-height: 100%;
  overflow: hidden;
  line-height: 1.15;
  text-wrap: balance;
  text-align: center;
}
.areacorner {
  left: 0;
  z-index: 30;
}

/* Reading guide: a long plan puts 26 weeks between a name and its Status or Learning, so the
   row under the pointer takes a faint brand tint, sticky name cell included. */
.row {
  display: contents;
}
.row {
  --row-base: var(--color-base-100);
  --row-bg: var(--row-base);
}
/* Trouble tints, measured on both themes: base-content stays ≥ 10.8:1 on them
   and the status inks (bars, borders) ≥ 3.3:1. */
.row-at-risk {
  --row-base: color-mix(in oklab, var(--color-warning) 18%, var(--color-base-100));
}
.row-off-track {
  --row-base: color-mix(in oklab, var(--color-alarm) 26%, var(--color-base-100));
}
/* Hover only where there is one: on touch, :hover sticks to the last row tapped. */
@media (hover: hover) {
  .row:hover {
    --row-bg: color-mix(in oklab, var(--color-primary) 7%, var(--row-base));
  }
}
.row-at-risk .namecell,
.row-off-track .namecell {
  font-weight: 700;
}
.row-at-risk .bar,
.row-at-risk .riser,
.row-off-track .bar,
.row-off-track .riser {
  opacity: 1;
}
.row-at-risk .bar,
.row-off-track .bar {
  height: 3px;
}
.namecell,
.cell,
.learncell {
  --cell-bg: var(--row-bg);
  background-color: var(--cell-bg);
}

.namecell {
  position: sticky;
  left: var(--area-w);
  z-index: 10;
  display: flex;
  align-items: center;
  min-height: 2rem;
  padding: 0 0.6rem;
  font-size: 0.8rem;
  font-weight: 500;
  border-bottom: 1px solid var(--color-base-200);
}
.disclosure {
  position: relative;
  flex: none;
  width: 1rem; /* one indent step, so a child's name lines up under its parent's */
  font-size: 0.75rem;
  line-height: 1;
  color: color-mix(in oklab, var(--color-base-content) 60%, var(--color-base-100));
  cursor: pointer;
}
/* 24×24 hit area (WCAG 2.5.8) around a glyph kept 1rem wide for the indent. */
.disclosure::before {
  content: "";
  position: absolute;
  inset: 50% auto auto 50%;
  width: 1.5rem;
  height: 1.5rem;
  transform: translate(-50%, -50%);
}
.disclosure:hover {
  color: var(--color-primary);
}
/* One glyph that turns, so fold and unfold read as the same control changing
   state. */
.chevron {
  display: inline-block;
  transition: rotate var(--dur-fast) var(--ease-in-out);
}
.disclosure[aria-expanded="true"] .chevron {
  rotate: 90deg;
}
/* Unfold: the revealed rows fade in and settle 4px down out of their parent.
   @starting-style fires on insertion only, and only rows a toggle revealed
   carry the class. Folding is instant: the user already decided. */
.row.unfolding > * {
  transition:
    opacity var(--dur-fast) var(--ease-out),
    translate var(--dur-fast) var(--ease-out);
}
@starting-style {
  .row.unfolding > * {
    opacity: 0;
    translate: 0 -4px;
  }
}
@media (prefers-reduced-motion: reduce) {
  @starting-style {
    .row.unfolding > * {
      translate: none;
    }
  }
}
.disclosure:focus-visible {
  outline: 2px solid var(--color-primary);
  border-radius: 0.2rem;
}
.childcount {
  flex: none;
  margin-left: 0.3rem;
  font-size: 0.75rem;
  color: var(--color-ink-muted);
}
.below {
  display: inline-block;
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  margin-left: 0.4rem;
  border-radius: 50%;
}
.below-off-track {
  background: var(--color-ink-error);
}
.below-at-risk {
  background: var(--color-ink-warning);
}
.out-of-order {
  flex: none;
  margin-left: 0.3rem;
  font-size: 0.75rem;
}
.namecell .truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The name opens the Feature's details: the one place a cut-off name, its
   Status and its Problem can all be read without hover or a long scroll. */
/* Apart from the name, as a person rather than part of it; a few chips on one
   row sit closer to each other than to the name. */
.presence-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  margin-left: 0.5rem;
  padding: 0 0.375rem;
  border-radius: 9999px;
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1.4;
  white-space: nowrap;
}
.presence-chip + .presence-chip {
  margin-left: 0.25rem;
}
/* The photo hugs the chip's rounded start, inside its colour. */
.chip-face {
  width: 0.875rem;
  height: 0.875rem;
  margin-left: -0.25rem;
}
.namebtn {
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
@media (hover: hover) {
  .namebtn:hover {
    text-decoration: underline dotted;
    text-underline-offset: 0.2em;
  }
}
.namebtn:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
  border-radius: 0.2rem;
}
/* A finger needs taller rows than a pointer: 40px, and a disclosure hit area
   to match. */
@media (pointer: coarse) {
  .namecell,
  .cell,
  .learncell {
    min-height: 2.5rem;
  }
  .disclosure::before {
    width: 2.5rem;
    height: 2.5rem;
  }
}

.cell {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 2rem;
  border-bottom: 1px solid var(--color-base-200);
}
.bar {
  position: absolute;
  top: 50%;
  height: 2px;
  transform: translateY(-50%);
  background: currentColor;
  opacity: 0.55;
}
.bar.full {
  left: 0;
  right: 0;
}
.bar.left {
  left: 0;
  right: 50%;
} /* enters from the left, stops at the glyph */
.bar.right {
  left: 50%;
  right: 0;
} /* starts at the first glyph, runs right */
/* The riser's way in when a glyph sits on the start week: ┣━ before the symbol. */
.bar.stub {
  left: calc(50% - var(--stub));
  right: 50%;
}
/* Past the latest estimate, up to the Forecast: computed, not committed. */
.bar.dashed {
  background: repeating-linear-gradient(to right, currentColor 0 4px, transparent 4px 7px);
}
/* Carries the eye across empty Weeks to the row's Status; fainter than any bar. */
.lead {
  position: absolute;
  top: 50%;
  height: 1px;
  transform: translateY(-50%);
  background: repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px 5px);
  opacity: 0.5;
}
.lead.full {
  left: 0;
  right: 0;
}
.lead.right {
  left: 50%;
  right: 0;
}
/* Fixed height, not a share of the cell: a tall Area stretches its rows, and
   the tick must stay in scale with the line and glyphs beside it. */
.riser {
  position: absolute;
  left: 50%;
  top: 50%;
  height: 0.875rem;
  width: 2px;
  transform: translate(-50%, -50%);
  background: currentColor;
  opacity: 0.55;
}
.riser.stub {
  left: calc(50% - var(--stub));
}
.glyph {
  position: relative;
  z-index: 1;
  font-size: 0.95rem;
  line-height: 1;
  padding: 0 0.18rem;
  /* halo so the bar reads as passing behind, not through, the symbol */
  background: var(--cell-bg);
  border-radius: 0.3rem;
}

/* Chip in its own column, text beside it, both centred on the row's axis so
   the chip lines up with the bar rather than riding on the first line. */
.learncell {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-content: center;
  align-items: center;
  column-gap: 0.5rem;
  min-height: 2rem;
  padding: 0.125rem 0.6rem;
  font-size: 0.75rem;
  border-bottom: 1px solid var(--color-base-200);
}
.learncell .muted {
  color: var(--color-ink-muted);
}
.learncell .cause {
  max-width: 80ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* The text is a button that opens the full text in a popover. Capping its width
   is what stops one long sentence from widening the whole grid off-screen.
   In a monospace font 1ch is one character: 80 per line. */
.learncell .celltext {
  max-width: 80ch;
  text-wrap: pretty;
  padding: 0;
  border: 0;
  border-radius: 0.2rem;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.learncell .celltext:hover .clamp {
  text-decoration: underline dotted;
  text-underline-offset: 0.2em;
}
.learncell .celltext:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
/* At most two lines per part; the popover has the rest. */
.clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}
/* Problem → Countermeasure, one per line so a long Problem never truncates the
   action. The Problem is what a reviewer must see first, so it leads in bold. */
.learncell .celltext {
  line-height: 1.3;
}
.problem + .cm-line {
  margin-top: 0.2rem;
}
.trouble .problem {
  font-weight: 700;
}
/* The arrow leads its line: a hanging arrow would collide with the centred chip. */
.cm-line {
  display: flex;
  gap: 0.3em;
}
.cm-line .countermeasure {
  min-width: 0;
}
.arrow {
  font-weight: 700;
}

/* Full text of a cell. Without anchor positioning it falls back to the UA's
   centred popover, which is still readable and dismissible. */
.cellpop {
  width: max-content;
  max-width: min(28rem, calc(100vw - 2rem));
  padding: 0.75rem 0.9rem;
  border: 1px solid var(--color-base-300);
  border-radius: 0.4rem;
  background: var(--color-base-100);
  color: var(--color-base-content);
  box-shadow: 0 8px 24px color-mix(in oklch, black 16%, transparent);
  font-size: 0.8rem;
  line-height: 1.5;
}
@supports (position-anchor: --a) {
  .cellpop {
    inset: auto;
    margin: 0.25rem 0;
    position-area: bottom span-right;
    position-try-fallbacks:
      flip-inline,
      flip-block,
      flip-block flip-inline;
  }
}
.cellpop .popname {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  font-weight: 700;
}
.cellpop .popstatus {
  font-weight: 500;
  color: var(--color-ink-muted);
}
.cellpop dt {
  font-size: 0.6875rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-ink-muted);
}
.cellpop dd {
  margin: 0 0 0.5rem;
  overflow-wrap: anywhere;
}
.cellpop dd:last-child {
  margin-bottom: 0;
}
.cellpop .muted {
  color: var(--color-ink-muted);
}
/* Fades in from 98% scale; closes faster. Scale rather than a slide because
   the popover may flip above or beside its text, so no direction holds.
   Reduced motion keeps the fade only. */
.cellpop {
  transition-property: opacity, scale, display, overlay;
  transition-duration: var(--dur-exit-fast);
  transition-timing-function: var(--ease-out);
  transition-behavior: allow-discrete;
}
.cellpop:popover-open {
  transition-duration: var(--dur-fast);
}
.cellpop:not(:popover-open) {
  opacity: 0;
  scale: 0.98;
}
@starting-style {
  .cellpop:popover-open {
    opacity: 0;
    scale: 0.98;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cellpop:not(:popover-open) {
    scale: none;
  }
  @starting-style {
    .cellpop:popover-open {
      scale: none;
    }
  }
}
.legend-problem {
  font-style: normal;
  font-weight: 700;
  color: var(--color-base-content);
}

/* "today" — a neutral grey column (red is reserved for problems) */
.cell.col-now {
  --cell-bg: color-mix(in oklab, var(--color-base-content) 7%, var(--row-bg));
}
.col-ms {
  border-left: 2px dashed color-mix(in oklab, var(--color-base-content) 30%, var(--color-base-100));
}

/* Break weeks: hatched, so they still read when they are also "now".
   A tiled square holding two stripes, not a repeating-linear-gradient: Firefox
   drops most of a diagonal repeating gradient's stripes in the PNG export. */
.cell.col-off,
.hcell.col-off {
  --hatch: color-mix(in oklab, var(--color-base-content) 9%, transparent);
  background-image: linear-gradient(
    135deg,
    var(--hatch) 0 17%,
    transparent 17% 50%,
    var(--hatch) 50% 67%,
    transparent 67%
  );
  background-size: 8px 8px;
}
.off-flag {
  color: color-mix(in oklab, var(--color-base-content) 65%, var(--color-base-100));
  font-weight: 500;
}
.off-icon {
  color: color-mix(in oklab, var(--color-base-content) 45%, var(--color-base-100));
}

.legend {
  margin-top: 0.75rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.25rem;
  font-size: 0.75rem;
  color: var(--color-ink-muted);
}
.legend b {
  font-weight: 700;
}
.legend-below {
  margin: 0 0.3rem 0 0;
}
.dash-swatch {
  display: inline-block;
  width: 1rem;
  height: 2px;
  margin-left: 0.2rem;
  vertical-align: 0.2rem;
  opacity: 0.55;
  background: repeating-linear-gradient(to right, currentColor 0 4px, transparent 4px 7px);
}
.now-swatch {
  display: inline-block;
  width: 0.8rem;
  height: 0.8rem;
  vertical-align: -0.1rem;
  border-radius: 0.15rem;
  background: color-mix(in oklab, var(--color-base-content) 7%, var(--color-base-100));
  border: 1px solid color-mix(in oklab, var(--color-base-content) 22%, var(--color-base-100));
}
.off-swatch {
  display: inline-block;
  width: 0.8rem;
  height: 0.8rem;
  vertical-align: -0.1rem;
  border-radius: 0.15rem;
  border: 1px solid color-mix(in oklab, var(--color-base-content) 22%, var(--color-base-100));
  --hatch: color-mix(in oklab, var(--color-base-content) 18%, transparent);
  background-image: linear-gradient(
    135deg,
    var(--hatch) 0 20%,
    transparent 20% 50%,
    var(--hatch) 50% 70%,
    transparent 70%
  );
  background-size: 7px 7px;
}
</style>
