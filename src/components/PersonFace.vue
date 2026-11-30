<script setup lang="ts">
import { ref, watch } from "vue"

/**
 * A Colleague's Google photo, or the fallback slot when they have none or it
 * fails to load. Decorative: the name always sits beside it or in a title. No
 * referrer, so Google never learns which plan is open.
 */
const props = defineProps<{ picture: string | null }>()

const failed = ref(false)
watch(
  () => props.picture,
  () => (failed.value = false),
)
</script>

<template>
  <span class="person-face">
    <img
      v-if="picture && !failed"
      class="face"
      :src="picture"
      alt=""
      referrerpolicy="no-referrer"
      decoding="async"
      draggable="false"
      @error="failed = true"
    />
    <slot v-else />
  </span>
</template>

<style scoped>
/* Sized by its caller; with no photo and no fallback it takes no room. */
.person-face {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}
.person-face:empty {
  display: none;
}
.face {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  object-fit: cover;
}
</style>
