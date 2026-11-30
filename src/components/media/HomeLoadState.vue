<template>
  <div
    v-if="mediaStore.home.loading || failed.length"
    class="section-status"
    aria-live="polite"
  >
    <p
      v-if="mediaStore.home.loading && hasContent"
      role="status"
    >
      Loading more titles…
    </p>
    <!-- One failed row names itself; several (the server is down) make one
         message with one retry, not a stack of identical alerts. -->
    <p
      v-if="failed.length"
      role="alert"
    >
      {{ failed.length === 1 ? failed[0][1].error : `Could not load ${failed.length} rows.` }}
      <button
        type="button"
        @click="retry"
      >
        Try again
      </button>
    </p>
  </div>
</template>
<script setup>
import { computed } from 'vue'
import { useMediaStore } from '@/stores/media'
const mediaStore = useMediaStore()
const failed = computed(() => Object.entries(mediaStore.home.sections).filter(([, section]) => section.error))
// "More" only once something is on screen; before that the page shows its own
// first-load state.
const hasContent = computed(() => mediaStore.home.rails.length > 0)
function retry () {
  for (const [id] of failed.value) mediaStore.loadHome(id)
}
</script>
<style scoped lang="sass">
.section-status
  color: var(--color-text-muted)
  button
    min-height: var(--control-size)
    margin-left: 12px
    padding: 8px 14px
    border: 1px solid var(--color-border)
    border-radius: var(--radius-sm)
    background: var(--color-surface)
    color: var(--color-text)
</style>
