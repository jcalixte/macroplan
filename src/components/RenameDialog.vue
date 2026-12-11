<script setup lang="ts">
import { ref, computed, watch, nextTick, useId } from "vue"
import { t } from "../i18n"
import { stepId } from "../model/parse"
import type { Target } from "../model/rename"

// Gives a name anew. The source edit happens in the editor; this only asks for
// a name that is not blank and not another's of the same kind.
const props = defineProps<{
  /** What is being renamed; null while closed. */
  target: Target | null
  /** Whether a name already belongs to another of the target's kind. */
  taken: (to: string) => boolean
}>()
const emit = defineEmits<{ rename: [to: string]; close: [] }>()

const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const titleId = useId()
const errorId = useId()
const draft = ref("")
// The error waits for a first submit, so it doesn't scold mid-word.
const tried = ref(false)

const name = computed(() => props.target?.name ?? null)
// A Step is named within its Feature, so it is shown with it.
const shown = computed(() => {
  const target = props.target
  return target?.kind === "step" ? stepId(target.feature, target.name) : target?.name
})

watch(
  () => props.target,
  async (target) => {
    const name = target?.name ?? null
    await nextTick()
    const d = dialog.value
    if (!d) return
    if (name != null && !d.open) {
      draft.value = name
      tried.value = false
      d.showModal()
      await nextTick()
      input.value?.select()
    } else if (name == null && d.open) {
      d.close()
    }
  },
  { immediate: true },
)

const error = computed(() => {
  const m = t.value.app.rename
  const to = draft.value.trim()
  const kind = props.target?.kind
  if (!to) return m.empty
  if (kind && kind !== "milestone" && kind !== "break" && props.taken(to)) return m.taken[kind](to)
  return null
})

function submit() {
  tried.value = true
  if (error.value) return
  const to = draft.value.trim()
  if (to === name.value) return emit("close")
  // Close first: that hands focus back to the editor, which the rename edits.
  // Left open, the modal keeps it in this field, where Enter left it.
  dialog.value?.close()
  emit("rename", to)
}

// A click on the ::backdrop lands on the <dialog> itself.
function onDialogClick(e: MouseEvent) {
  if (e.target === dialog.value) emit("close")
}
</script>

<template>
  <dialog
    ref="dialog"
    class="rename"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
    @click="onDialogClick"
  >
    <form class="panel" novalidate @submit.prevent="submit">
      <header>
        <h3 :id="titleId" class="title">{{ target && t.app.rename.title[target.kind] }}</h3>
        <p class="from">{{ shown }}</p>
      </header>
      <label class="field">
        <span class="label-text">{{ t.app.rename.label }}</span>
        <input
          ref="input"
          v-model="draft"
          type="text"
          class="input w-full"
          :class="{ 'input-error': tried && error }"
          spellcheck="false"
          autocomplete="off"
          :aria-invalid="tried && !!error"
          :aria-describedby="tried && error ? errorId : undefined"
        />
      </label>
      <p v-if="tried && error" :id="errorId" class="error" role="alert">{{ error }}</p>
      <p v-else-if="target" class="hint">{{ t.app.rename.hint[target.kind] }}</p>
      <footer class="actions">
        <button type="button" class="btn btn-ghost" @click="emit('close')">
          {{ t.app.rename.cancel }}
        </button>
        <button type="submit" class="btn btn-primary">{{ t.app.rename.submit }}</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.rename {
  width: min(28rem, calc(100vw - 2rem));
  max-width: none;
  margin: auto;
  padding: 0;
  border: 1px solid var(--color-base-300);
  border-radius: var(--radius-box);
  background: var(--color-base-100);
  color: var(--color-base-content);
  box-shadow: 0 24px 48px -12px color-mix(in oklab, black 28%, transparent);
}
.rename::backdrop {
  background: color-mix(in oklab, var(--color-base-content) 28%, transparent);
}
.rename[open] {
  animation: rise var(--dur-base) var(--ease-out);
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(0.5rem);
  }
}
@media (prefers-reduced-motion: reduce) {
  .rename[open] {
    animation: none;
  }
}
.panel {
  display: grid;
  gap: 0.75rem;
  padding: 1rem 1rem 1.25rem;
}
.title {
  font-size: 1.125rem;
  font-weight: 700;
  line-height: 1.2;
}
.from {
  margin-top: 0.25rem;
  font-size: 0.8125rem;
  color: var(--color-ink-muted);
  overflow-wrap: anywhere;
}
.field {
  display: grid;
  gap: 0.375rem;
}
.label-text {
  font-size: 0.8125rem;
  font-weight: 600;
}
.hint,
.error {
  font-size: 0.8125rem;
}
.hint {
  color: var(--color-ink-muted);
}
.error {
  color: var(--color-error);
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
