<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, useId, watch } from "vue"
import { blockKeys, type Block } from "./completion"
import { t } from "../i18n"
import { tomlToHtml, useTomlHighlighter } from "../composables/useTomlHighlighter"

// Every block a plan can hold and the keys it takes. The keys and their hints
// are the completion popup's own lists, so a key the popup offers shows here.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const SPEC_URL = "https://git.apoena.dev/api/v1/repos/julien/macroplan/raw/docs/format.md"
const ORDER: Block[] = ["feature", "step", "milestone", "break", "plan"]

const dialog = ref<HTMLDialogElement>()
const titleId = useId()
const idPrefix = useId()
const highlighter = useTomlHighlighter()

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
  return ORDER.map((block) => {
    const strings = t.value.reference.blocks[block]
    return {
      block,
      id: `${idPrefix}-${block}`,
      keys: keys[block],
      html: tomlToHtml(highlighter.value, strings.example),
      ...strings,
    }
  })
})

// Prose marks keys and values in `backticks`; odd pieces are code.
function inline(text: string) {
  return text.split("`").map((text, i) => ({ text, code: i % 2 === 1 }))
}

// How a block works reads as a note; what people get wrong, as a pitfall.
// A kind with nothing to say for a block shows no callout at all.
function callouts(s: { notes: readonly string[]; pitfalls: readonly string[] }) {
  return [
    { kind: "note", label: t.value.reference.notes, items: s.notes },
    { kind: "pitfall", label: t.value.reference.pitfalls, items: s.pitfalls },
  ].filter((c) => c.items.length > 0)
}

// The index scrolls the dialog, not the page's hash: the app routes on #hash.
// Focus follows to the block's heading so a keyboard reader lands there too.
function jump(id: string) {
  const heading = document.getElementById(id)
  if (!heading) return
  const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  heading.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" })
  heading.focus({ preventScroll: true })
}

type CopyState = "copied" | "failed"
const copyState = reactive<Partial<Record<Block, CopyState>>>({})
const copyTimers = new Map<Block, ReturnType<typeof setTimeout>>()

async function copy(block: Block, text: string) {
  let state: CopyState = "copied"
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    state = "failed"
  }
  copyState[block] = state
  clearTimeout(copyTimers.get(block))
  copyTimers.set(
    block,
    setTimeout(() => delete copyState[block], 2000),
  )
}
onBeforeUnmount(() => copyTimers.forEach(clearTimeout))

const copyLabel = (block: Block) =>
  copyState[block] === "copied"
    ? t.value.reference.copied
    : copyState[block] === "failed"
      ? t.value.reference.copyFailed
      : t.value.reference.copy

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

      <nav class="index" :aria-label="t.reference.jumpTo">
        <ul>
          <li v-for="s in sections" :key="s.block">
            <button type="button" class="jump" @click="jump(s.id)">
              <code>{{ s.header }}</code>
            </button>
          </li>
        </ul>
      </nav>

      <section
        v-for="s in sections"
        :key="s.block"
        :data-block="s.block"
        class="block"
        :aria-labelledby="s.id"
      >
        <header class="block-head">
          <h3 :id="s.id" tabindex="-1">
            <code>{{ s.header }}</code>
          </h3>
          <p class="description">
            <template v-for="(part, i) in inline(s.description)" :key="i">
              <code v-if="part.code" class="term">{{ part.text }}</code>
              <template v-else>{{ part.text }}</template>
            </template>
          </p>
        </header>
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
        <template v-for="c in callouts(s)" :key="c.kind">
          <aside class="callout" :class="c.kind">
            <strong class="callout-label">{{ c.label }}</strong>
            <ul class="callout-list" :class="{ several: c.items.length > 1 }">
              <li v-for="(item, r) in c.items" :key="r">
                <template v-for="(part, i) in inline(item)" :key="i">
                  <code v-if="part.code" class="term">{{ part.text }}</code>
                  <template v-else>{{ part.text }}</template>
                </template>
              </li>
            </ul>
          </aside>
        </template>
        <figure class="example">
          <div class="example-code" v-html="s.html" />
          <button
            type="button"
            class="copy btn btn-ghost btn-sm"
            :class="copyState[s.block]"
            :aria-label="`${copyLabel(s.block)}, ${s.header}`"
            @click="copy(s.block, s.example)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path v-if="copyState[s.block] === 'copied'" d="M5 12l5 5l10 -10" />
              <template v-else>
                <path
                  d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666"
                />
                <path
                  d="M4.012 16.737a2 2 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"
                />
              </template>
            </svg>
            <span aria-hidden="true">{{ copyLabel(s.block) }}</span>
          </button>
        </figure>
      </section>

      <p class="sr-only" aria-live="polite">
        <template v-for="s in sections" :key="s.block">
          <span v-if="copyState[s.block]">{{ copyLabel(s.block) }}: {{ s.header }}</span>
        </template>
      </p>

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

/* The index: sticks to the top of the dialog while the blocks scroll under it. */
.index {
  --jump-h: 2rem;
  position: sticky;
  top: 0;
  z-index: 1;
  margin: -0.5rem -1rem 0;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--color-base-300);
  background: var(--color-base-100);
}
@media (pointer: coarse) {
  .index {
    --jump-h: 2.75rem;
  }
}
.index ul {
  display: flex;
  gap: 0.25rem;
  overflow-x: auto;
  scrollbar-width: none;
}
.jump {
  flex: none;
  min-height: var(--jump-h);
  padding: 0 0.5rem;
  border: 1px solid var(--color-base-300);
  border-radius: var(--radius-field);
  font-size: 0.8125rem;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
}
.jump:hover {
  border-color: var(--color-primary);
  background: color-mix(in oklab, var(--color-primary) 8%, var(--color-base-100));
}
.jump:focus-visible,
.block-head h3:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: no-preference) {
  .jump:active {
    scale: 0.97;
  }
}

.block {
  display: grid;
  min-width: 0;
  gap: 0.75rem;
}
.block + .block {
  padding-top: 1.5rem;
  border-top: 1px solid var(--color-base-200);
}
.block-head {
  display: grid;
  gap: 0.25rem;
}
.block-head h3 {
  /* Clears the sticky index when the index scrolls a block into view. */
  scroll-margin-top: 4rem;
  justify-self: start;
  border-radius: var(--radius-field);
}
@media (pointer: coarse) {
  .block-head h3 {
    scroll-margin-top: 4.75rem;
  }
}
.block-head code {
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--color-primary);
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
  font-weight: 500;
}
.keys td {
  color: var(--color-ink-muted);
}
@media (max-width: 29.9375rem) {
  .keys th {
    width: auto;
    white-space: nowrap;
  }
}

/* Two callouts, told apart by their label first and their colour second.
   A note explains how a block works: neutral, so it never reads as a hazard.
   A pitfall is what people get wrong: amber, the app's colour for trouble.
   Same size as the description and keys: smaller would read as fine print. */
.callout {
  --callout-ink: var(--color-ink-muted);
  display: grid;
  gap: 0.375rem;
  padding: 0.75rem 1rem 0.75rem 0.875rem;
  border-left: 3px solid var(--callout-ink);
  border-radius: 0 var(--radius-field) var(--radius-field) 0;
  background: var(--color-base-200);
  font-size: 0.875rem;
  line-height: 1.6;
}
.callout.pitfall {
  --callout-ink: var(--color-ink-warning);
  background: color-mix(in oklab, var(--color-warning) 10%, var(--color-base-100));
}
/* Amber ink is 4.17:1 on this tint in light: enough for the bar and dashes,
   short of 4.5:1 for the small label, which keeps full ink. */
.pitfall .callout-label {
  color: var(--color-base-content);
}
.callout-label {
  color: var(--color-ink-muted);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
/* One rule per item, so a reader finds the one they need instead of parsing
   a paragraph. A lone rule stays a plain paragraph: a single bullet is noise. */
.callout-list {
  display: grid;
  gap: 0.5rem;
}
.callout-list.several li {
  position: relative;
  padding-left: 1rem;
}
.callout-list.several li::before {
  content: "";
  position: absolute;
  left: 0.125rem;
  top: 0.8em;
  width: 0.375rem;
  height: 2px;
  border-radius: 1px;
  background: var(--callout-ink);
}

.example {
  position: relative;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--color-base-300);
  border-radius: var(--radius-field);
  /* base-100, as in the editor: the Shiki pair is measured there (weakest token
     4.55:1); on light base-200 it would fall under 4.5:1. */
  background: var(--color-base-100);
}
.example-code :deep(pre.shiki) {
  margin: 0;
  padding: 0.75rem;
  background: transparent !important;
  font-size: 0.8125rem;
  line-height: 1.5;
  overflow-x: auto;
}
.example-code :deep(pre.shiki),
.example-code :deep(pre.shiki code) {
  font-family: var(--font-mono, ui-monospace, monospace);
}
.example-code :deep(pre.shiki span) {
  color: light-dark(var(--shiki-light), var(--shiki-dark));
}
.copy {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  gap: 0.375rem;
  font-weight: 500;
  color: var(--color-ink-muted);
}
.copy:hover,
.copy.copied {
  color: var(--color-base-content);
}
.copy.copied svg {
  stroke: var(--color-ink-success);
}
.copy.failed {
  color: var(--color-ink-error);
}
@media (pointer: coarse) {
  .copy {
    min-height: 2.75rem;
  }
}
.copy svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

code {
  font-family: var(--font-mono, ui-monospace, monospace);
}
/* A key or value named in prose: a chip, so it reads as something to type.
   Tinted from base-content, so it sits on the page and the callout alike.
   Regular weight and a faint tint: the monospace already marks it, and a
   sentence naming five keys must still read as a sentence. */
.term {
  padding: 0 0.25em;
  border-radius: var(--radius-selector, 0.25rem);
  background: color-mix(in oklab, var(--color-base-content) 7%, transparent);
  font-size: 0.92em;
  white-space: nowrap;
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
  .reference .head button,
  .reference .index,
  .reference .copy {
    display: none;
  }
  .reference .example pre.shiki span {
    color: var(--shiki-light);
  }
  .reference .block-head code {
    color: black;
  }
  .reference .block {
    break-inside: avoid;
  }
  .reference .example pre.shiki {
    overflow: visible;
    white-space: pre-wrap;
  }

  /* One A4 sheet, to pin by the desk: two columns of compact type. Selectors
     start at .reference[open] to outrank the scoped screen rules. */
  @page reference {
    size: A4;
    margin: 8mm;
  }
  .reference[open] {
    page: reference;
    font-size: 7.5pt;
    line-height: 1.3;
  }
  .reference[open] .panel {
    display: block;
    columns: 2;
    column-gap: 6mm;
    padding: 0;
  }
  .reference[open] .head,
  .reference[open] .foot {
    column-span: all;
  }
  .reference[open] .head {
    margin-bottom: 3mm;
  }
  .reference[open] .title {
    font-size: 12pt;
  }
  .reference[open] .intro,
  .reference[open] .description,
  .reference[open] .keys,
  .reference[open] .foot {
    font-size: 7.5pt;
  }
  /* A block may split between its parts, never inside one, so the two
     columns balance even though [[step]] alone is a third of the sheet. */
  .reference[open] .block {
    display: block;
    break-inside: auto;
    margin-bottom: 3mm;
  }
  .reference[open] .block > * + * {
    margin-top: 1.2mm;
  }
  .reference[open] .block > * {
    break-inside: avoid;
  }
  .reference[open] .block-head {
    break-after: avoid;
  }
  .reference[open] .block + .block {
    padding-top: 0;
    border-top: 0;
  }
  .reference[open] .block-head {
    gap: 0;
  }
  .reference[open] .block-head code {
    font-size: 9pt;
  }
  .reference[open] .keys th,
  .reference[open] .keys td {
    padding: 0.2mm 0;
  }
  .reference[open] .keys th {
    width: 1%;
    padding-right: 3mm;
    white-space: nowrap;
  }
  .reference[open] .callout {
    gap: 0;
    padding: 1.2mm 2mm;
    font-size: 7pt;
    line-height: 1.3;
  }
  .reference[open] .callout-label {
    font-size: 6pt;
  }
  .reference[open] .callout-list {
    gap: 0.6mm;
  }
  .reference[open] .callout-list.several li {
    padding-left: 2.2mm;
  }
  .reference[open] .callout-list.several li::before {
    left: 0;
    width: 1.2mm;
    height: 0.5pt;
  }
  .reference[open] .example pre.shiki {
    padding: 1.2mm 2mm;
    font-size: 7pt;
    line-height: 1.25;
  }
  .reference[open] .term {
    padding: 0 0.15em;
  }
  .reference[open] .foot {
    margin-top: 1mm;
  }
}
</style>
