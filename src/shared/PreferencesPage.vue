<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue"
import type { SharedState } from "../library/types"
import { colorFor, initials, safePicture, textOn } from "../library/presenceView"
import PersonFace from "../components/PersonFace.vue"
import { addWeeks, weekLabel } from "../model/week"
import { browserLocale, locale, localeChoice, t, LOCALES } from "../i18n"
import type { LocaleChoice } from "../i18n"
import { ENDONYM } from "../i18n/names"
import type { ThemeChoice } from "../composables/useTheme"

const props = defineProps<{
  shared: SharedState
  themeChoice: ThemeChoice
}>()

const emit = defineEmits<{
  close: []
  theme: [choice: ThemeChoice]
}>()

const me = computed(() => props.shared.me.value)
const picture = computed(() => safePicture(me.value?.picture))
const color = computed(() => colorFor(me.value?.email ?? ""))

const sessionEnds = computed(() => {
  const at = me.value?.expiresAt
  if (!at) return null
  const when = new Intl.DateTimeFormat(locale.value, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(at))
  return t.value.prefs.sessionEnds(when)
})

// What the grid's week axis looks like in a language: the choice shows its effect.
const SAMPLE_FROM = "2026-06-15"
const sampleAxis = (l: string) =>
  `${weekLabel(SAMPLE_FROM, l)} → ${weekLabel(addWeeks(SAMPLE_FROM, 3), l)}`

const languageOptions = computed(() => [
  {
    value: null as LocaleChoice,
    label: t.value.prefs.browser,
    detail: t.value.prefs.browserIs(ENDONYM[browserLocale.value]),
    lang: undefined as string | undefined,
    sample: sampleAxis(browserLocale.value),
  },
  ...LOCALES.map((l) => ({
    value: l as LocaleChoice,
    label: ENDONYM[l],
    detail: null as string | null,
    lang: l as string | undefined,
    sample: sampleAxis(l),
  })),
])

const saving = ref<"idle" | "saving" | "saved" | "error">("idle")
async function pickLocale(choice: LocaleChoice) {
  if (choice === localeChoice.value && saving.value !== "error") return
  saving.value = "saving"
  try {
    await props.shared.setLocale(choice)
    saving.value = "saved"
  } catch {
    saving.value = "error"
  }
}

const themeOptions = computed(() => [
  { value: null as ThemeChoice, label: t.value.prefs.system },
  { value: "light" as ThemeChoice, label: t.value.prefs.light },
  { value: "dark" as ThemeChoice, label: t.value.prefs.dark },
])

const heading = ref<HTMLElement>()
onMounted(() => nextTick(() => heading.value?.focus()))

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Escape" && !e.defaultPrevented) {
    e.preventDefault()
    emit("close")
  }
}
</script>

<template>
  <main class="prefs" aria-labelledby="prefs-title" @keydown="onKeydown">
    <div class="prefs-inner">
      <button type="button" class="btn btn-ghost btn-sm back" @click="emit('close')">
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12l14 0" />
          <path d="M5 12l6 6" />
          <path d="M5 12l6 -6" />
        </svg>
        {{ t.prefs.back }}
      </button>

      <h1 id="prefs-title" ref="heading" tabindex="-1" class="title">{{ t.prefs.title }}</h1>

      <section v-if="me" class="row" aria-labelledby="prefs-account">
        <h2 id="prefs-account" class="section-label">{{ t.prefs.account }}</h2>
        <div class="account">
          <span class="face" :style="{ backgroundColor: color, color: textOn(color) }">
            <PersonFace :picture="picture" class="face-img">
              <span aria-hidden="true">{{ initials(me.name) }}</span>
            </PersonFace>
          </span>
          <div class="min-w-0 flex-1">
            <p class="name truncate">{{ me.name }}</p>
            <p class="muted truncate">{{ me.email }}</p>
            <p v-if="sessionEnds" class="muted">{{ sessionEnds }}</p>
          </div>
          <button type="button" class="btn btn-sm" @click="shared.signOut()">
            {{ t.prefs.signOut }}
          </button>
        </div>
      </section>

      <section class="row" aria-labelledby="prefs-language">
        <div>
          <h2 id="prefs-language" class="section-label">{{ t.prefs.language }}</h2>
          <p class="hint">{{ t.prefs.languageHint }}</p>
        </div>
        <div>
          <div class="options" role="radiogroup" aria-labelledby="prefs-language">
            <label
              v-for="o in languageOptions"
              :key="o.value ?? 'browser'"
              class="option"
              :class="{ checked: localeChoice === o.value }"
            >
              <input
                type="radio"
                name="locale"
                class="radio radio-primary radio-sm"
                :checked="localeChoice === o.value"
                :disabled="saving === 'saving'"
                @change="pickLocale(o.value)"
              />
              <span class="option-text">
                <span class="option-label" :lang="o.lang">{{ o.label }}</span>
                <span v-if="o.detail" class="muted">{{ o.detail }}</span>
              </span>
              <span class="sample" :lang="o.lang" aria-hidden="true">{{ o.sample }}</span>
            </label>
          </div>
          <p class="save-status" role="status">
            <span v-if="saving === 'saving'" class="muted">{{ t.prefs.saving }}</span>
            <span v-else-if="saving === 'saved'" class="ok">{{ t.prefs.saved }}</span>
            <span v-else-if="saving === 'error'" class="err">{{ t.prefs.saveFailed }}</span>
          </p>
        </div>
      </section>

      <section class="row" aria-labelledby="prefs-theme">
        <div>
          <h2 id="prefs-theme" class="section-label">{{ t.prefs.theme }}</h2>
          <p class="hint">{{ t.prefs.themeHint }}</p>
        </div>
        <div class="join" role="radiogroup" aria-labelledby="prefs-theme">
          <input
            v-for="o in themeOptions"
            :key="o.value ?? 'system'"
            type="radio"
            name="theme"
            class="btn btn-sm join-item"
            :aria-label="o.label"
            :checked="themeChoice === o.value"
            @change="emit('theme', o.value)"
          />
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.prefs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: clamp(1rem, 4vw, 3rem) 1rem 3rem;
}
.prefs-inner {
  max-width: 44rem;
  margin-inline: auto;
}
.back {
  margin-left: -0.75rem;
  gap: 0.5rem;
}
.title {
  margin: 0.75rem 0 1.5rem;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.2;
  outline: none;
}
/* Label column on the left from tablet width, stacked on a phone. */
.row {
  display: grid;
  gap: 0.75rem;
  padding-block: 1.5rem;
  border-top: 1px solid var(--color-base-300);
}
@media (min-width: 48rem) {
  .row {
    grid-template-columns: 13rem 1fr;
    gap: 2rem;
  }
}
.section-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-ink-muted);
}
.hint {
  margin-top: 0.5rem;
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--color-ink-muted);
}
.muted {
  font-size: 0.75rem;
  color: var(--color-ink-muted);
}
.account {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.face {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  flex: none;
  border-radius: 9999px;
  padding: 2px;
  font-size: 0.875rem;
  font-weight: 700;
}
.face-img {
  width: 100%;
  height: 100%;
}
.name {
  font-weight: 600;
}
.options {
  display: grid;
  border: 1px solid var(--color-base-300);
  border-radius: var(--radius-box);
  background: var(--color-base-100);
  overflow: hidden;
}
.option {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 3rem;
  padding: 0.625rem 1rem;
  cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out);
}
.option + .option {
  border-top: 1px solid var(--color-base-300);
}
.option:hover {
  background: var(--color-base-200);
}
.option.checked {
  background: color-mix(in oklab, var(--color-primary) 8%, var(--color-base-100));
}
.option:has(:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.option:has(:disabled) {
  cursor: progress;
}
.option-text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.option-label {
  font-weight: 500;
}
/* The week axis as the grid draws it in that language. */
.sample {
  flex: none;
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-muted);
}
@media (max-width: 30rem) {
  .sample {
    display: none;
  }
}
.save-status {
  min-height: 1.5rem;
  margin-top: 0.5rem;
  font-size: 0.75rem;
}
.ok {
  color: var(--color-ink-success);
}
.err {
  color: var(--color-ink-error);
}
.icon {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
@media (prefers-reduced-motion: reduce) {
  .option {
    transition: none;
  }
}
</style>
