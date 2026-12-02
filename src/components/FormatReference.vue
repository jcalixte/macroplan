<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue"
import { blockKeys, type Block } from "./completion"
import { t } from "../i18n"

// Every block a plan can hold and the keys it takes. The keys and their hints
// are the completion popup's own lists, so a key the popup offers shows here.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const SPEC_URL = "https://git.apoena.dev/julien/macroplan/src/branch/main/docs/format.md"
const ORDER: Block[] = ["feature", "step", "milestone", "break", "plan"]

const dialog = ref<HTMLDialogElement>()
const titleId = useId()

watch(
  () => props.open,
  async (open) => {
    await nextTick()
    const d = dialog.value
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  },
  { immediate: true },
)

const sections = computed(() => {
  const keys = blockKeys(t.value.editor.completion)
  return ORDER.map((block) => ({ block, keys: keys[block], ...t.value.reference.blocks[block] }))
})

function print() {
  window.print()
}

// A click on the ::backdrop lands on the <dialog> itself.
function onDialogClick(e: MouseEvent) {
  if (e.target === dialog.value) emit("close")
}
</script>

<template>
  <dialog
    ref="dialog"
    class="reference"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
    @click="onDialogClick"
  >
    <div v-if="open" class="panel">
      <header class="head">
        <div>
          <h2 :id="titleId" class="title">{{ t.reference.title }}</h2>
          <p class="intro">{{ t.reference.intro }}</p>
        </div>
        <button
          type="button"
          class="print btn btn-ghost btn-square"
          :aria-label="t.reference.print"
          :title="t.reference.print"
          @click="print"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M17 17h2a2 2 0 0 0 2 -2v-4a2 2 0 0 0 -2 -2h-14a2 2 0 0 0 -2 2v4a2 2 0 0 0 2 2h2"
            />
            <path d="M17 9v-4a2 2 0 0 0 -2 -2h-6a2 2 0 0 0 -2 2v4" />
            <path
              d="M7 15a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2l0 -4"
            />
          </svg>
        </button>
        <button
          type="button"
          class="close btn btn-ghost btn-square"
          :aria-label="t.reference.close"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18 6l-12 12" />
            <path d="M6 6l12 12" />
          </svg>
        </button>
      </header>

      <section v-for="s in sections" :key="s.block" :data-block="s.block" class="block">
        <h3 class="block-head">
          <code>{{ s.header }}</code>
        </h3>
        <p class="description">{{ s.description }}</p>
        <table class="keys">
          <thead class="sr-only">
            <tr>
              <th scope="col">{{ t.reference.key }}</th>
              <th scope="col">{{ t.reference.hint }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="k in s.keys" :key="k.label">
              <th scope="row">
                <code>{{ k.label }}</code>
              </th>
              <td>{{ k.detail }}</td>
            </tr>
          </tbody>
        </table>
        <p class="rule">{{ s.rule }}</p>
        <pre class="example"><code>{{ s.example }}</code></pre>
      </section>

      <footer class="foot">
        <a class="link" :href="SPEC_URL" target="_blank" rel="noopener">
          {{ t.reference.fullSpec }} ↗
        </a>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.reference {
  width: min(40rem, calc(100vw - 2rem));
  max-width: none;
  max-height: 90dvh;
  margin: auto;
  padding: 0;
  border: 1px solid var(--color-base-300);
  border-radius: var(--radius-box);
  background: var(--color-base-100);
  color: var(--color-base-content);
  box-shadow: 0 24px 48px -12px color-mix(in oklab, black 28%, transparent);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.reference::backdrop {
  background: color-mix(in oklab, var(--color-base-content) 28%, transparent);
}
/* A phone: the whole screen, scrolled like a page. */
@media (max-width: 47.9375rem) {
  .reference {
    width: 100%;
    max-height: 100dvh;
    height: 100dvh;
    border: 0;
    border-radius: 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
}
.reference[open] {
  animation: rise var(--dur-base) var(--ease-out);
}
.reference[open]::backdrop {
  animation: fade var(--dur-base) var(--ease-out);
}
@keyframes rise {
  from {
    opacity: 0;
    translate: 0 1rem;
  }
}
@keyframes fade {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  @keyframes rise {
    from {
      opacity: 0;
    }
  }
}

.panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.5rem;
  padding: 1rem 1rem 1.25rem;
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
}
.head > div {
  flex: 1;
}
.title {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.2;
}
.intro {
  margin-top: 0.25rem;
  font-size: 0.875rem;
  color: var(--color-ink-muted);
}
.print,
.close {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  margin-top: -0.5rem;
}
.close {
  margin-right: -0.5rem;
}
.print svg,
.close svg {
  width: 1.25rem;
  height: 1.25rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
}

.block {
  display: grid;
  min-width: 0;
  gap: 0.5rem;
}
.block-head code {
  font-size: 1rem;
  font-weight: 700;
}
.description {
  font-size: 0.875rem;
}
.keys {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.keys tr + tr {
  border-top: 1px solid var(--color-base-200);
}
.keys th,
.keys td {
  padding: 0.25rem 0;
  text-align: left;
  vertical-align: baseline;
}
.keys th {
  width: 10rem;
  padding-right: 1rem;
  font-weight: 400;
}
.keys td {
  color: var(--color-ink-muted);
}
.rule {
  font-size: 0.8125rem;
  color: var(--color-ink-muted);
}
.example {
  margin: 0;
  padding: 0.75rem;
  border-radius: var(--radius-field);
  background: var(--color-base-200);
  font-size: 0.8125rem;
  line-height: 1.5;
  overflow-x: auto;
}
code,
.example {
  font-family: var(--font-mono, ui-monospace, monospace);
}
.foot {
  font-size: 0.875rem;
}
.link {
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>

<style>
/* Printing with the reference open prints the reference alone: everything
   else in the app is dropped, except the ancestors that hold the dialog. */
@media print {
  body:has(.reference[open])
    #app
    *:not(:has(.reference[open]), .reference[open], .reference[open] *) {
    display: none !important;
  }
  .reference[open] {
    position: absolute;
    inset: 0 auto auto 0;
    width: 100%;
    max-height: none;
    height: auto;
    overflow: visible;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    animation: none;
    background: white;
    color: black;
  }
  .reference[open]::backdrop {
    display: none;
  }
  .reference .head button {
    display: none;
  }
  .reference .block {
    break-inside: avoid;
  }
  .reference .example {
    overflow: visible;
    white-space: pre-wrap;
  }
}
</style>
