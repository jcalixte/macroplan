<script setup lang="ts">
import { onMounted, ref } from "vue"
import { renderSignInButton } from "./google"

const props = defineProps<{
  clientId: string
  /** The first allowed domain: Google offers only accounts from it. */
  domain: string
  error?: string | null
  /** Just the button, for the session banner, instead of the full-page panel. */
  inline?: boolean
}>()

const emit = defineEmits<{ credential: [credential: string] }>()

const host = ref<HTMLElement>()
const unavailable = ref(false)

onMounted(() => {
  if (!host.value) return
  renderSignInButton(host.value, props.clientId, props.domain, (c) => emit("credential", c)).catch(
    () => (unavailable.value = true),
  )
})
</script>

<template>
  <div v-if="inline" class="flex items-center gap-2">
    <div ref="host"></div>
    <span v-if="error" class="text-sm text-ink-error">{{ error }}</span>
  </div>
  <div v-else class="sign-in-panel" role="dialog" aria-modal="true" aria-labelledby="sign-in-title">
    <div class="card w-full max-w-sm border border-base-300 bg-base-100 shadow-lg">
      <div class="card-body items-start gap-3">
        <img src="/favicon.svg" alt="" class="size-8" />
        <h1 id="sign-in-title" class="card-title">Sign in to the shared Library</h1>
        <p class="text-sm text-ink-muted">
          Every Colleague with an <strong>@{{ domain }}</strong> Google account sees and edits the
          same Macroplans.
        </p>
        <div ref="host" class="min-h-10"></div>
        <p v-if="unavailable" class="text-sm text-ink-error" role="alert">
          Google sign-in could not load. Check your connection and reload.
        </p>
        <p v-if="error" class="text-sm text-ink-error" role="alert">{{ error }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sign-in-panel {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: color-mix(in oklab, var(--color-base-200) 92%, transparent);
  backdrop-filter: blur(4px);
}
</style>
