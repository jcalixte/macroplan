<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, nextTick, watch } from "vue"
import { getCompletions, type CompletionContext } from "./completion"
import { fitPopup } from "./popupFit"
import { deleteQuotePair, midString, typeQuote, type Edit } from "./quotes"
import { deleteToLineStart } from "./lineDelete"
import { openLineAbove } from "./lineAbove"
import { mapOffset, renameEdits, targetAt, type Target } from "../model/rename"
import { caretBox, lineOf, lineStarts, type EditorMetrics } from "./caretGeometry"
import { firstName, textOn, type RemoteCaret } from "../library/presenceView"
import PersonFace from "./PersonFace.vue"
import type { LongTextHint, VersionHint } from "../model/hints"
import { t } from "../i18n"
import { tomlToHtml, useTomlHighlighter } from "../composables/useTomlHighlighter"

const props = withDefaults(
  defineProps<{
    modelValue: string
    error: string | null
    /** The 1-based lines the error points at: marked, and listed to jump to. */
    errorLines?: number[]
    hints?: LongTextHint[]
    versionHint?: VersionHint | null
    readonly?: boolean
    /** "custom": undo/redo keys are emitted for the parent component's own history (a
     *  shared Library undoes only this author's edits), not left to the browser. */
    history?: "native" | "custom"
    /** Other Colleagues' carets in a shared plan. */
    carets?: RemoteCaret[]
  }>(),
  {
    errorLines: () => [],
    hints: () => [],
    versionHint: null,
    readonly: false,
    history: "native",
    carets: () => [],
  },
)
const emit = defineEmits<{
  "update:modelValue": [value: string]
  undo: []
  redo: []
}>()

const textarea = ref<HTMLTextAreaElement>()
const backdrop = ref<HTMLElement>()
const popupEl = ref<HTMLElement>()
const highlighter = useTomlHighlighter()

// ── Completion popup state ───────────────────────────────────────────────────
const completion = ref<CompletionContext | null>(null)
const selected = ref(0)
const popup = ref({ left: 0, top: 0 })
// Suppress the popup for one keystroke after Escape, so it doesn't pop straight
// back open while the author is still typing the word they just dismissed.
let justEscaped = false
// Pixel metrics of the (monospace, non-wrapping) textarea. Measured again once
// the web font has loaded: the fallback font's glyphs are a different width.
const metrics = shallowRef<EditorMetrics>({ charWidth: 8, lineHeight: 20, padLeft: 16, padTop: 14 })

onMounted(() => {
  measure()
  void document.fonts?.ready.then(measure)
})

function measure() {
  const el = textarea.value
  if (!el) return
  const cs = getComputedStyle(el)
  const ctx = document.createElement("canvas").getContext("2d")!
  ctx.font = `${cs.fontSize} ${cs.fontFamily}`
  const lh = parseFloat(cs.lineHeight) // px value in every modern browser
  metrics.value = {
    charWidth: ctx.measureText("0000000000").width / 10,
    lineHeight: Number.isNaN(lh) || lh < 4 ? parseFloat(cs.fontSize) * 1.6 : lh,
    padLeft: parseFloat(cs.paddingLeft),
    padTop: parseFloat(cs.paddingTop),
  }
}

/** Recompute suggestions from the live textarea value + caret. `invoked` when
 *  the author asked for them (Ctrl+Space or ⌥+Space), which also opens them on a
 *  bare line and inside a string. Unasked, the popup opens on an empty `"|"` and
 *  keeps filtering as the value is typed, but never pops up mid-string: editing
 *  a word inside an existing value is writing, not picking. */
function refresh(invoked = false) {
  const el = textarea.value
  if (!el) return
  const caret = el.selectionStart
  const quiet = justEscaped || (!invoked && !completion.value && midString(el.value, caret))
  completion.value = quiet
    ? null
    : getCompletions(el.value, caret, undefined, t.value.editor.completion, invoked)
  selected.value = 0
  if (completion.value) position()
}

/** Place the popup just below the caret (monospace ⇒ column × charWidth). */
function position() {
  const el = textarea.value
  if (!el) return
  const before = el.value.slice(0, el.selectionStart)
  const lineIndex = before.split("\n").length - 1
  const line = before.slice(before.lastIndexOf("\n") + 1)
  let col = 0
  for (const ch of line) col = ch === "\t" ? col + (2 - (col % 2)) : col + 1
  const m = metrics.value
  const caretLeft = m.padLeft + col * m.charWidth - el.scrollLeft
  const caretTop = m.padTop + lineIndex * m.lineHeight - el.scrollTop
  popup.value = { left: caretLeft, top: caretTop + m.lineHeight }
  // The popup has no measurable size until Vue has rendered it; adjust once it does.
  nextTick(() => keepInView(caretLeft, caretTop))
}

/** Nudge the popup back inside the window once it has a measurable size. */
function keepInView(caretLeft: number, caretTop: number) {
  const el = textarea.value
  const list = popupEl.value
  if (!el || !list) return
  // popup left/top are relative to `.surface`, which the textarea fills exactly, so
  // the textarea rect bridges those local coordinates to the window.
  const ta = el.getBoundingClientRect()
  const box = list.getBoundingClientRect()
  popup.value = fitPopup({
    caret: { left: caretLeft, top: caretTop },
    lineHeight: metrics.value.lineHeight,
    box: { width: box.width, height: box.height },
    origin: { left: ta.left, top: ta.top },
    viewport: { width: window.innerWidth, height: window.innerHeight },
  })
}

function accept(i: number) {
  const el = textarea.value
  const ctx = completion.value
  if (!el || !ctx) return
  const item = ctx.items[i]
  const caret = ctx.from + item.insert.length
  completion.value = null
  emit("update:modelValue", el.value.slice(0, ctx.from) + item.insert + el.value.slice(ctx.to))
  nextTick(() => {
    el.setSelectionRange(caret, caret)
    el.focus()
    trackCaret()
    // Chain only after completing a key (insert ends `= `), so its values pop
    // up next. A value or header is terminal — re-running would re-offer it.
    if (item.insert.endsWith("= ")) refresh()
  })
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== "Escape") justEscaped = false
  if (props.history === "custom" && historyKey(e)) return
  if (suggestKey(e)) {
    e.preventDefault()
    if (!props.readonly) refresh(true)
    return
  }
  if (quoteKey(e) || lineStartKey(e) || lineAboveKey(e)) return
  const ctx = completion.value
  if (!ctx) return
  const move = (delta: number) => {
    e.preventDefault()
    selected.value = (selected.value + delta + ctx.items.length) % ctx.items.length
  }
  // Ctrl+N / Ctrl+P mirror ArrowDown / ArrowUp (readline-style navigation).
  if (e.ctrlKey && (e.key === "n" || e.key === "p")) {
    move(e.key === "n" ? 1 : -1)
    return
  }
  switch (e.key) {
    case "ArrowDown":
      move(1)
      break
    case "ArrowUp":
      move(-1)
      break
    case "Enter":
    case "Tab":
      // Both accept the highlighted item whenever the popup is open. To insert a
      // newline instead, dismiss the popup with Escape first, then press Enter.
      e.preventDefault()
      accept(selected.value)
      break
    case "Escape":
      e.preventDefault()
      completion.value = null
      justEscaped = true
      break
    // Caret jumps would leave the popup stranded at a stale spot — close it.
    case "ArrowLeft":
    case "ArrowRight":
    case "Home":
    case "End":
      completion.value = null
      break
  }
}

/** `"` opens and closes a pair; Backspace in an empty pair removes both. True
 *  when the key was handled here instead of by the browser. */
function quoteKey(e: KeyboardEvent): boolean {
  const el = textarea.value
  if (!el || props.readonly || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false
  const { value, selectionStart: start, selectionEnd: end } = el
  const edit =
    e.key === '"'
      ? typeQuote(value, start, end)
      : e.key === "Backspace"
        ? deleteQuotePair(value, start, end)
        : null
  if (!edit) return false
  e.preventDefault()
  applyEdit(el, edit)
  return true
}

/** ⌘Backspace with nothing before the caret on its line deletes just the line
 *  break, like Backspace. True when the key was handled here. */
function lineStartKey(e: KeyboardEvent): boolean {
  const el = textarea.value
  if (!el || props.readonly || e.isComposing || e.key !== "Backspace") return false
  if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
  const edit = deleteToLineStart(el.value, el.selectionStart, el.selectionEnd)
  if (!edit) return false
  e.preventDefault()
  applyEdit(el, edit)
  return true
}

/** ⇧Enter opens a line above the caret's, even with suggestions showing. True
 *  when the key was handled here. */
function lineAboveKey(e: KeyboardEvent): boolean {
  const el = textarea.value
  if (!el || props.readonly || e.isComposing || e.key !== "Enter") return false
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false
  e.preventDefault()
  applyEdit(el, openLineAbove(el.value, el.selectionStart))
  return true
}

/** Apply `edit` through the browser's own editing, so its undo still steps over
 *  it, or by hand where that's unavailable. Either way v-model hears of it. */
function applyEdit(el: HTMLTextAreaElement, edit: Edit, suggest = true) {
  if (edit.from !== edit.to || edit.insert) {
    el.setSelectionRange(edit.from, edit.to)
    const command = edit.insert ? "insertText" : "delete"
    // execCommand fires `input`, and onInput emits the new value.
    // execCommand edits whatever has focus: only the textarea will do.
    const native =
      document.activeElement === el &&
      typeof document.execCommand === "function" &&
      document.execCommand(command, false, edit.insert)
    if (!native) {
      el.value = el.value.slice(0, edit.from) + edit.insert + el.value.slice(edit.to)
      emit("update:modelValue", el.value)
    }
  }
  el.setSelectionRange(edit.caret, edit.caret)
  trackCaret()
  if (edit.insert && suggest) refresh()
  else completion.value = null
}

/** The name the caret is on or in, if any. */
function targetAtCaret(): Target | null {
  const el = textarea.value
  return el ? targetAt(el.value, el.selectionStart) : null
}

/** Rename `target` and every reference to it, as one edit, so a single undo
 *  takes it all back. False when nothing names it. */
function rename(target: Target, to: string): boolean {
  const el = textarea.value
  if (!el || props.readonly) return false
  const edits = renameEdits(el.value, target, to)
  if (!edits.length) return false
  const first = edits[0].from
  const last = edits[edits.length - 1].to
  let insert = ""
  let at = first
  for (const e of edits) {
    insert += el.value.slice(at, e.from) + e.insert
    at = e.to
  }
  const caret = mapOffset(edits, el.selectionStart)
  el.focus()
  applyEdit(el, { from: first, to: last, insert, caret }, false)
  return true
}

/** Ctrl+Space, or ⌥/Alt+Space for Macs where Ctrl+Space switches the input
 *  source. By `code`: on a Mac ⌥+Space types a non-breaking space as `key`. */
function suggestKey(e: KeyboardEvent): boolean {
  if (e.metaKey || e.shiftKey || e.code !== "Space") return false
  return e.ctrlKey !== e.altKey
}

/** ⌘/Ctrl+Z → undo, ⇧⌘Z / Ctrl+Y → redo. True when the key was one of them. */
function historyKey(e: KeyboardEvent): boolean {
  const key = e.key.toLowerCase()
  const mod = e.metaKey || e.ctrlKey
  const action =
    mod && key === "z" ? (e.shiftKey ? "redo" : "undo") : e.ctrlKey && key === "y" ? "redo" : null
  if (!action) return false
  e.preventDefault()
  completion.value = null
  if (props.readonly) return true
  if (action === "undo") emit("undo")
  else emit("redo")
  return true
}

/** Edit-menu and gesture undo arrive as input, not keys: route them the same way. */
function onBeforeinput(e: InputEvent) {
  if (props.history !== "custom") return
  if (e.inputType !== "historyUndo" && e.inputType !== "historyRedo") return
  e.preventDefault()
  if (props.readonly) return
  if (e.inputType === "historyUndo") emit("undo")
  else emit("redo")
}

const hintLines = computed(() =>
  props.hints.map((h) => t.value.editor.longText(h.id, h.field, h.length, h.limit)),
)
const versionLine = computed(() => {
  const v = props.versionHint
  if (!v) return null
  return v.kind === "undeclared"
    ? t.value.editor.versionUndeclared(v.latest)
    : t.value.editor.versionOlder(v.declared, v.latest)
})

const highlighted = computed(() => {
  // a trailing newline needs a trailing char so the last backdrop line keeps height
  const code = props.modelValue.endsWith("\n") ? props.modelValue + " " : props.modelValue
  return tomlToHtml(highlighter.value, code)
})

defineExpose({ focus: () => textarea.value?.focus(), textarea, targetAtCaret, rename })

function onInput(e: Event) {
  emit("update:modelValue", (e.target as HTMLTextAreaElement).value)
  trackCaret()
  // Deleting text (backspace, forward-delete, cut) shouldn't summon the popup —
  // the author is removing, not asking for suggestions. Close it and stop.
  if ((e as InputEvent).inputType?.startsWith("delete")) {
    completion.value = null
    return
  }
  refresh()
}

function syncScroll() {
  if (!textarea.value || !backdrop.value) return
  backdrop.value.scrollTop = textarea.value.scrollTop
  backdrop.value.scrollLeft = textarea.value.scrollLeft
  scroll.value = { left: textarea.value.scrollLeft, top: textarea.value.scrollTop }
  if (completion.value) position()
}

// ── Line numbers ─────────────────────────────────────────────────────────────
const scroll = ref({ left: 0, top: 0 })
const starts = computed(() => lineStarts(props.modelValue))
// Every line the caret can reach, the empty one after a final newline included.
const lineTotal = computed(() => starts.value.length)
const digits = computed(() => Math.max(2, String(lineTotal.value).length))
// 0-based index of the line holding the caret's moving end.
const caretLine = ref(0)

function trackCaret() {
  const el = textarea.value
  if (!el) return
  const head = el.selectionDirection === "backward" ? el.selectionStart : el.selectionEnd
  caretLine.value = lineOf(starts.value, head)
}
// A Colleague's edit above the caret moves its line without a local event.
watch(
  () => props.modelValue,
  () => nextTick(trackCaret),
)

// ── Error lines ──────────────────────────────────────────────────────────────
// Listed in the error bar up to this many; every one is marked in the gutter.
const LISTED_LINES = 5
const wrongLines = computed(() => new Set(props.errorLines))
const listedLines = computed(() => props.errorLines.slice(0, LISTED_LINES))

/** Put the caret at the start of `line` (1-based) and bring it into view. */
function goToLine(line: number) {
  const el = textarea.value
  if (!el) return
  const at = starts.value[Math.min(line, starts.value.length) - 1] ?? 0
  el.focus()
  el.setSelectionRange(at, at)
  const top = metrics.value.padTop + (line - 1) * metrics.value.lineHeight
  if (top < el.scrollTop || top + metrics.value.lineHeight > el.scrollTop + el.clientHeight) {
    el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  }
  syncScroll()
  trackCaret()
}

// ── Remote carets ────────────────────────────────────────────────────────────
// The name flag shows for a while after a caret moves, then folds to a tab.
const NAME_SHOWN_MS = 2000
// Flags this close to the top edge drop below their line instead, unclipped.
const FLAG_ROOM_PX = 16
const named = ref(new Set<number>())
const lastMove = new Map<number, number>()
const timers = new Map<number, ReturnType<typeof setTimeout>>()

watch(
  () => props.carets,
  (carets) => {
    for (const c of carets) {
      if (lastMove.get(c.clientId) === c.movedAt) continue
      lastMove.set(c.clientId, c.movedAt)
      named.value = new Set(named.value).add(c.clientId)
      clearTimeout(timers.get(c.clientId))
      timers.set(
        c.clientId,
        setTimeout(() => {
          const next = new Set(named.value)
          next.delete(c.clientId)
          named.value = next
        }, NAME_SHOWN_MS),
      )
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => timers.forEach(clearTimeout))

const remote = computed(() =>
  props.carets.map((c) => {
    const box = caretBox(props.modelValue, starts.value, c.anchor, c.head, metrics.value)
    return {
      ...c,
      ...box,
      label: firstName(c.name),
      ink: textOn(c.color),
      named: named.value.has(c.clientId),
      below: box.y - scroll.value.top < FLAG_ROOM_PX,
    }
  }),
)
</script>

<template>
  <div class="editor">
    <div class="code">
      <div class="gutter" aria-hidden="true" :style="{ '--digits': digits }">
        <div class="gutter-lines" :style="{ transform: `translateY(${-scroll.top}px)` }">
          <div
            v-for="n in lineTotal"
            :key="n"
            class="gutter-line"
            :class="{ current: n - 1 === caretLine, wrong: error && wrongLines.has(n) }"
          >
            {{ n }}
          </div>
        </div>
      </div>
      <div class="surface">
        <div ref="backdrop" class="backdrop" aria-hidden="true" v-html="highlighted" />
        <div v-if="error && errorLines.length" class="wrong-lines" aria-hidden="true">
          <div
            v-for="n in errorLines"
            :key="n"
            class="wrong-line"
            :style="{ top: metrics.padTop + (n - 1) * metrics.lineHeight - scroll.top + 'px' }"
          />
        </div>
        <div v-if="remote.length" class="remote" aria-hidden="true">
          <div
            class="remote-content"
            :style="{ transform: `translate(${-scroll.left}px, ${-scroll.top}px)` }"
          >
            <template v-for="c in remote" :key="c.clientId">
              <div
                v-for="(r, i) in c.selection"
                :key="i"
                class="remote-selection"
                :style="{
                  '--who': c.color,
                  left: r.x + 'px',
                  top: r.y + 'px',
                  width: r.w + 'px',
                  height: metrics.lineHeight + 'px',
                }"
              />
              <div
                class="remote-caret"
                :class="{ named: c.named, below: c.below }"
                :style="{
                  '--who': c.color,
                  '--who-ink': c.ink,
                  left: c.x + 'px',
                  top: c.y + 'px',
                  height: metrics.lineHeight + 'px',
                }"
              >
                <span class="remote-flag"
                  ><PersonFace v-if="c.picture" :picture="c.picture" class="flag-face" />{{
                    c.label
                  }}</span
                >
              </div>
            </template>
          </div>
        </div>
        <textarea
          ref="textarea"
          class="input"
          :value="modelValue"
          :readonly="readonly"
          spellcheck="false"
          autocapitalize="off"
          autocorrect="off"
          autocomplete="off"
          :aria-label="t.editor.sourceLabel"
          @beforeinput="onBeforeinput"
          @input="onInput"
          @scroll="syncScroll"
          @keydown="onKeydown"
          @keyup="trackCaret"
          @mouseup="trackCaret"
          @select="trackCaret"
          @focus="trackCaret"
          @blur="completion = null"
        ></textarea>
        <ul
          v-if="completion"
          ref="popupEl"
          class="completion"
          :style="{ left: popup.left + 'px', top: popup.top + 'px' }"
        >
          <li
            v-for="(item, i) in completion.items"
            :key="item.label"
            :class="{ active: i === selected }"
            @mousedown.prevent="accept(i)"
          >
            <span class="label">{{ item.label }}</span>
            <span v-if="item.detail" class="detail">{{ item.detail }}</span>
          </li>
        </ul>
      </div>
    </div>
    <div v-if="error" class="editor-error" role="alert">
      <span class="font-semibold">{{ t.editor.cantParse }}</span> {{ error }}
      <span v-if="listedLines.length" class="error-lines">
        <button
          v-for="n in listedLines"
          :key="n"
          type="button"
          class="error-line"
          @click="goToLine(n)"
        >
          {{ t.editor.goToLine(n) }}
        </button>
        <span v-if="errorLines.length > listedLines.length">{{
          t.editor.moreLines(errorLines.length - listedLines.length)
        }}</span>
      </span>
    </div>
    <template v-else>
      <div v-if="hintLines.length" class="editor-hint" role="status">
        <span class="font-semibold">{{ t.editor.tooLong }}</span>
        <ul>
          <li v-for="hint in hintLines" :key="hint">{{ hint }}</li>
        </ul>
      </div>
      <div v-if="versionLine" class="editor-version" role="status">{{ versionLine }}</div>
    </template>
  </div>
</template>

<style scoped>
.editor {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.code {
  /* The source's type metrics, shared by the gutter, the backdrop and the input
     so a line number, a coloured line and its caret all sit on one baseline. */
  --code-size: 0.8rem;
  /* Integer px, NOT a unitless ratio: a fractional line box (0.8rem × 1.6 =
     20.48px) is rounded differently by a <textarea> than by the <pre> backdrop,
     so the caret drifts further from its glyph the more lines precede it —
     visible at the bottom of a tall file. An integer height rounds identically. */
  --code-line: 20px;
  --code-pad-block: 0.9rem;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  font-size: var(--code-size);
}
/* Line numbers: outside the textarea, so they never scroll sideways and copy
   never picks them up. Muted until the caret's line, which reads at full ink. */
.gutter {
  position: relative;
  overflow: hidden;
  width: calc(var(--digits) * 1ch + 1.25rem);
  padding: var(--code-pad-block) 0.5rem 0 0.75rem;
  background: var(--color-base-100);
  border-right: 1px solid var(--color-base-200);
  color: var(--color-ink-muted);
  line-height: var(--code-line);
  text-align: right;
  font-variant-numeric: tabular-nums;
  user-select: none;
  pointer-events: none;
}
.gutter-line {
  height: var(--code-line);
}
.code:focus-within .gutter-line.current {
  color: var(--color-base-content);
}
/* A line the parse error points at: the number in error ink, on the tint
   .wrong-line carries across the text. */
.gutter-line.wrong,
.code:focus-within .gutter-line.wrong {
  margin-right: -0.5rem;
  padding-right: 0.5rem;
  color: var(--color-ink-error);
  font-weight: 700;
  background: color-mix(in oklch, var(--color-error) 16%, transparent);
}
.surface {
  position: relative;
  min-width: 0;
}
/* Backdrop (highlighted) and textarea (input) share identical box metrics so the
   transparent input text sits exactly over its colored Shiki copy. */
.backdrop,
.input {
  position: absolute;
  inset: 0;
  margin: 0;
  border: 0;
  padding: var(--code-pad-block) 1rem;
  font-family: inherit; /* Fira Code, from the global theme */
  font-size: var(--code-size);
  line-height: var(--code-line);
  tab-size: 2;
  white-space: pre;
}
.backdrop {
  z-index: 0;
  pointer-events: none;
  overflow: hidden; /* scroll is driven by the textarea via syncScroll */
  background: var(--color-base-100);
  color: var(--color-base-content);
}
/* Neutralise Shiki's own <pre> chrome — the .backdrop provides padding/metrics. */
.backdrop :deep(pre.shiki) {
  margin: 0;
  padding: 0;
  background: transparent !important;
  white-space: pre;
}
.backdrop :deep(pre.shiki),
.backdrop :deep(pre.shiki code) {
  font: inherit;
}
/* DaisyUI sets color-scheme per Theme, so light-dark() follows a picked Theme
   and the system one alike. */
.backdrop :deep(pre.shiki span) {
  color: light-dark(var(--shiki-light), var(--shiki-dark));
}
/* Over the highlighted copy, under the transparent input. */
.wrong-lines {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}
.wrong-line {
  position: absolute;
  left: 0;
  right: 0;
  height: var(--code-line);
  background: color-mix(in oklch, var(--color-error) 12%, transparent);
}
/* Other Colleagues' carets: above the highlighted copy, under the transparent
   input, and never in the way of the pointer. */
.remote {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}
.remote-content {
  position: absolute;
  inset: 0;
}
.remote-selection {
  position: absolute;
  background: color-mix(in oklab, var(--who) 24%, transparent);
}
/* The bar is the colour mixed toward the text colour, as the status inks are:
   every palette colour alone falls under 3:1 on one Theme or the other; mixed
   it is ≥ 3.7:1 on both. */
.remote-caret {
  position: absolute;
  width: 2px;
  margin-left: -1px;
  background: color-mix(in oklab, var(--who) 60%, var(--color-base-content));
}
/* Folded, the flag is a small tab on top of the bar that still says "someone". */
.remote-caret::before {
  content: "";
  position: absolute;
  left: 0;
  top: -3px;
  width: 6px;
  height: 4px;
  border-radius: 1px;
  background: inherit;
}
.remote-caret.below::before {
  top: auto;
  bottom: -3px;
}
.remote-flag {
  position: absolute;
  left: 0;
  bottom: 100%;
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 5px;
  border-radius: 3px 3px 3px 0;
  background: var(--who);
  color: var(--who-ink);
  font-size: 0.65rem;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  opacity: 0;
  transform: translateY(2px);
  transform-origin: bottom left;
  transition:
    opacity var(--dur-exit-base) var(--ease-out),
    transform var(--dur-exit-base) var(--ease-out);
}
.flag-face {
  width: 12px;
  height: 12px;
  margin-left: -3px;
}
.remote-caret.below .remote-flag {
  bottom: auto;
  top: 100%;
  border-radius: 0 3px 3px 3px;
  transform: translateY(-2px);
}
.remote-caret.named .remote-flag {
  opacity: 1;
  transform: none;
  transition-duration: var(--dur-fast);
}
@media (prefers-reduced-motion: reduce) {
  .remote-flag {
    transition: none;
  }
}
.input {
  z-index: 1;
  /* A textarea has an intrinsic block size (its `rows`), so inset:0 alone won't
     stretch it the way it does the plain-div backdrop — pin both axes to fill. */
  width: 100%;
  height: 100%;
  overflow: auto;
  resize: none;
  outline: none;
  background: transparent;
  color: transparent;
  caret-color: var(--color-base-content);
}
.input::selection {
  background: color-mix(in oklch, var(--color-primary) 28%, transparent);
}
/* Completion popup, anchored just below the caret (see position()). */
.completion {
  position: absolute;
  z-index: 2;
  margin: 0;
  padding: 0.25rem;
  list-style: none;
  min-width: 16rem;
  max-width: 30rem;
  max-height: 14rem;
  overflow-y: auto;
  background: var(--color-base-100);
  border: 1px solid var(--color-base-300);
  border-radius: 0.4rem;
  box-shadow: 0 8px 24px color-mix(in oklch, black 16%, transparent);
}
.completion li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1.25rem;
  padding: 0.2rem 0.5rem;
  border-radius: 0.25rem;
  cursor: pointer;
  white-space: nowrap;
}
.completion li.active {
  background: color-mix(in oklch, var(--color-primary) 18%, transparent);
}
.completion .label {
  font-size: 0.78rem;
}
.completion .detail {
  font-size: 0.68rem;
  color: color-mix(in oklch, var(--color-base-content) 55%, transparent);
}
/* Advice, not an error: the plan still renders, so no alarm colour, just a
   warning rule on the edge. Scrolls past a few hints so the editor keeps its room. */
.editor-hint {
  max-height: 6.5rem;
  overflow-y: auto;
  padding: 0.5rem 1rem;
  font-size: 0.74rem;
  background: var(--color-base-200);
  color: var(--color-base-content);
  border-top: 2px solid var(--color-ink-warning);
}
.editor-hint ul {
  margin: 0.2rem 0 0;
  padding-left: 1rem;
  list-style: disc;
}
/* Information, not advice: a quiet line, no warning rule. */
.editor-version {
  padding: 0.35rem 1rem;
  font-size: 0.7rem;
  background: var(--color-base-200);
  color: color-mix(in oklch, var(--color-base-content) 70%, transparent);
  border-top: 1px solid var(--color-base-300);
}
.editor-error .error-lines {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.5rem;
  margin-left: 0.5rem;
}
.editor-error .error-line {
  padding: 0 0.35rem;
  border: 1px solid color-mix(in oklch, currentColor 45%, transparent);
  border-radius: 0.25rem;
  font: inherit;
  font-weight: 600;
  color: inherit;
  background: transparent;
  cursor: pointer;
}
.editor-error .error-line:hover {
  background: color-mix(in oklch, currentColor 14%, transparent);
}
.editor-error .error-line:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 1px;
}
.editor-error {
  padding: 0.6rem 1rem;
  font-size: 0.74rem;
  background: var(--color-error);
  color: var(--color-error-content);
  border-top: 1px solid color-mix(in oklch, black 12%, var(--color-error));
}
</style>
