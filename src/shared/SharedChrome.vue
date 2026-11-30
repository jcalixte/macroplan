<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import type { SharedState } from "../library/types"
import SignInPanel from "./SignInPanel.vue"

const props = defineProps<{
  shared: SharedState
  /** The open plan syncs: false in a tutorial lesson, which edits like a private plan. */
  synced: boolean
  activeId: string
}>()

const emit = defineEmits<{ toast: [kind: "ok" | "err", text: string] }>()

// The Offline banner waits until the plan has been live once: a plan still
// connecting for the first time shows nothing. The immediate run starts it from
// the status at mount, so a plan live before this chunk loaded still counts.
const wasLive = ref(false)
watch(
  [() => props.activeId, props.shared.status],
  ([id, status], [prevId]) => {
    if (id !== prevId) wasLive.value = status === "live"
    else if (status === "live") wasLive.value = true
  },
  { immediate: true },
)
watch(
  props.shared.notice,
  (text) => {
    if (!text) return
    emit("toast", "err", text)
    props.shared.notice.value = null
  },
  { immediate: true },
)
const offline = computed(
  () =>
    props.synced &&
    wasLive.value &&
    (props.shared.status.value === "offline" || props.shared.status.value === "connecting"),
)

// The session never slides: from an hour before it ends, offer a fresh sign-in.
const SESSION_WARNING_MS = 3_600_000
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = Date.now()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))
const sessionEndsSoon = computed(() => {
  const ends = props.shared.me.value?.expiresAt
  return !!ends && Date.parse(ends) - now.value <= SESSION_WARNING_MS
})

function reload() {
  location.reload()
}

const signInError = ref<string | null>(null)
async function signIn(credential: string) {
  try {
    await props.shared.signIn(credential)
    signInError.value = null
  } catch (e) {
    signInError.value = e instanceof Error ? e.message : String(e)
  }
}
</script>

<template>
  <div v-if="shared.status.value === 'outdated'" class="banner alert alert-warning" role="status">
    <span class="flex-1">A new version of Macroplan is out — reload to keep editing.</span>
    <button type="button" class="btn btn-sm" @click="reload">Reload</button>
  </div>
  <div v-if="offline" class="banner alert alert-warning alert-soft" role="status">
    {{
      shared.pending.value
        ? "Unsynced edits — keep this tab open until you're back online"
        : "Offline — read-only"
    }}
  </div>
  <div
    v-if="sessionEndsSoon && shared.status.value !== 'signed-out'"
    class="banner alert alert-info alert-soft"
    role="status"
  >
    <span class="flex-1">Your session ends soon — sign in again</span>
    <SignInPanel
      inline
      :client-id="shared.clientId"
      :domain="shared.domains[0]"
      :error="signInError"
      @credential="signIn"
    />
  </div>

  <div
    v-if="synced && shared.presence.clash.value"
    class="banner alert alert-warning alert-soft"
    role="status"
  >
    {{ shared.presence.clash.value.name }} is also editing {{ shared.presence.clash.value.block }}
  </div>

  <SignInPanel
    v-if="shared.status.value === 'signed-out'"
    :client-id="shared.clientId"
    :domain="shared.domains[0]"
    :error="signInError"
    @credential="signIn"
  />
</template>

<style scoped>
/* A full-width strip under the header, for the connection and the session. */
.banner {
  border-radius: 0;
  padding-block: 0.375rem;
  font-size: 0.875rem;
}
</style>
