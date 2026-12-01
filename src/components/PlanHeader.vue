<script setup lang="ts">
import { computed } from "vue"
import type { Plan } from "../model/types"
import { tallyPlan } from "../model/plan"
import { weekLabel } from "../model/week"
import { locale, t } from "../i18n"

const props = defineProps<{ plan: Plan }>()

const tally = computed(() => tallyPlan(props.plan))

const span = computed(() => {
  const w = props.plan.weeks
  const n = w.length
  const m = t.value.header
  if (n === 0) return m.noWeeks
  return `${weekLabel(w[0], locale.value)} → ${weekLabel(w[n - 1], locale.value)} · ${m.weeks(n)}`
})

// The legend's own vocabulary, so the readout and the grid speak the same
// glyphs. Zero counts are dropped: the line only names what is in the plan.
const items = computed(() => {
  const n = tally.value
  const m = t.value.header
  return [
    { n: n.onTime, glyph: "◉", cls: "text-ink-success", label: m.onTime },
    { n: n.late, glyph: "▲", cls: "text-ink-error", label: m.late },
    { n: n.offTrack, glyph: "", cls: "", label: m.offTrack, fill: "chip-off-track" },
    { n: n.atRisk, glyph: "", cls: "", label: m.atRisk, fill: "chip-at-risk" },
    { n: n.onTrack, glyph: "●", cls: "text-ink-success", label: m.onTrack },
    { n: n.slipping, glyph: "△", cls: "text-ink-warning", label: m.slipping(n.slipCauses) },
    { n: n.inFlight, glyph: "○", cls: "text-ink-muted", label: m.inFlight },
    { n: n.planned, glyph: "·", cls: "text-ink-muted", label: m.planned },
  ].filter((i) => i.n > 0)
})
</script>

<template>
  <header class="plan-header">
    <div class="title-line">
      <h2 class="plan-title">{{ plan.title }}</h2>
    </div>
    <p class="plan-span">{{ span }} · {{ t.header.features(tally.features) }}</p>
    <ul v-if="items.length || tally.milestones" class="readout" :aria-label="t.header.readout">
      <li v-for="i in items" :key="i.label" :class="i.fill && ['fill', i.fill]">
        <span v-if="i.glyph" class="glyph" :class="i.cls" aria-hidden="true">{{ i.glyph }}</span>
        <b>{{ i.n }}</b> {{ i.label }}
      </li>
      <li v-if="tally.milestones" class="ms" :class="{ 'has-unmet': tally.unmetMilestones }">
        <span class="glyph" aria-hidden="true">◆</span>
        <template v-if="tally.unmetMilestones">
          <b>{{ tally.unmetMilestones }}</b
          >{{ t.header.milestonesUnmet(tally.unmetMilestones, tally.milestones) }}
        </template>
        <template v-else>{{ t.header.milestonesMet(tally.milestones) }}</template>
      </li>
    </ul>
  </header>
</template>

<style scoped>
.plan-header {
  display: grid;
  gap: 0.25rem;
  margin-bottom: 1rem;
}
.title-line {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.plan-title {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: var(--color-base-content);
  overflow-wrap: anywhere;
}
.plan-span {
  font-size: 0.75rem;
  color: var(--color-ink-muted);
  font-variant-numeric: tabular-nums;
}
.readout {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin-top: 0.25rem;
  font-size: 0.8125rem;
  font-variant-ligatures: none;
}
.readout li {
  display: inline-flex;
  align-items: baseline;
  gap: 0.375rem;
  white-space: nowrap;
}
.readout b {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* Trouble leads the readout as the same filled pills the grid's chips use. */
.readout .fill {
  padding: 0 0.5rem;
  border-radius: 9999px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-size: 0.75rem;
  line-height: 1.6;
}
.readout .ms {
  padding-left: 1rem;
  border-left: 1px solid var(--color-base-300);
}
.readout .ms .glyph {
  color: var(--color-ink-muted);
}
.readout .ms.has-unmet,
.readout .ms.has-unmet .glyph {
  color: var(--color-ink-error);
}
</style>
