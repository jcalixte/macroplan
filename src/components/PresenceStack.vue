<script setup lang="ts">
import { computed } from "vue"
import { initials, textOn, type Person } from "../library/presenceView"
import PersonFace from "./PersonFace.vue"
import { t } from "../i18n"

/**
 * Who else is in the open plan, as overlapping faces in the navbar, so it shows
 * whichever panes are open. Past `max`, the rest fold into a "+N".
 */
const props = withDefaults(defineProps<{ people: Person[]; max?: number }>(), { max: 4 })

const where = (p: Person) => (p.block ? t.value.shared.editing(p.block) : t.value.shared.inPlan)

// "+1" would take the room of the face it hides: show that face instead.
const shown = computed(() =>
  props.people.length <= props.max ? props.people : props.people.slice(0, props.max - 1),
)
const rest = computed(() => props.people.slice(shown.value.length))
</script>

<template>
  <ul class="stack" :aria-label="t.shared.colleagues">
    <li
      v-for="p in shown"
      :key="p.clientId"
      class="avatar"
      :class="{ 'has-face': p.picture }"
      :title="`${p.name} · ${where(p)}`"
      :style="{ backgroundColor: p.color, color: textOn(p.color) }"
    >
      <PersonFace :picture="p.picture" class="avatar-face">
        <span aria-hidden="true">{{ initials(p.name) }}</span>
      </PersonFace>
      <span class="sr-only">{{ p.name }}, {{ where(p) }}</span>
    </li>
    <li
      v-if="rest.length"
      class="avatar more"
      :title="rest.map((p) => `${p.name} · ${where(p)}`).join('\n')"
    >
      <span aria-hidden="true">+{{ rest.length }}</span>
      <span class="sr-only">{{ t.shared.andOthers(rest.map((p) => p.name).join(", ")) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.stack {
  display: flex;
  flex-shrink: 0;
}
.avatar {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  margin-left: -0.5rem;
  border-radius: 9999px;
  /* The navbar's own colour, so overlapping faces read as separate. */
  border: 2px solid var(--color-base-100);
  font-size: 0.625rem;
  font-weight: 700;
  line-height: 1;
}
.avatar:first-child {
  margin-left: 0;
}
/* A photo sits inside a ring of the Colleague's colour, so it still matches
   their caret and chips. */
.avatar.has-face {
  padding: 2px;
}
.avatar-face {
  width: 100%;
  height: 100%;
}
.more {
  background: var(--color-base-300);
  color: var(--color-base-content);
}
</style>
