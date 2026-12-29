<template>
  <section
    class="shelf"
    :class="{ panorama }"
    :aria-label="title"
  >
    <div class="heading">
      <div class="heading-copy">
        <component :is="headingTag">
          <RouterLink
            v-if="panorama && actionLabel && actionTo"
            :to="actionTo"
            :title="actionLabel"
          >
            {{ title }}
          </RouterLink>
          <template v-else>
            {{ title }}
          </template>
        </component>
        <p
          v-if="subtitle"
          class="shelf-subtitle"
        >
          {{ subtitle }}
        </p>
      </div>
      <slot name="action">
        <RouterLink
          v-if="!panorama && actionLabel && actionTo"
          :to="actionTo"
          class="action-link"
        >
          {{ actionLabel }} <ChevronIcon />
        </RouterLink>
      </slot>
      <div
        v-if="canScroll"
        class="row-controls"
      >
        <button
          type="button"
          :aria-label="`Previous ${itemLabel} in ${title}`"
          :disabled="atStart"
          @click="scroll(-1)"
        >
          <ChevronIcon direction="left" />
        </button>
        <button
          type="button"
          :aria-label="`More ${itemLabel} in ${title}`"
          :disabled="atEnd"
          @click="scroll(1)"
        >
          <ChevronIcon />
        </button>
      </div>
    </div>
    <div
      ref="track"
      class="track motion-stagger"
      :class="{ 'people-track': type === 'person' }"
      tabindex="0"
      :aria-label="`${title}, scrollable ${itemLabel}`"
      @scroll.passive="updateScroll"
      @keydown.left.prevent="scroll(-1)"
      @keydown.right.prevent="scroll(1)"
    >
      <slot
        v-for="item in items"
        :key="`${type}-${item.id}`"
        name="item"
        :item="item"
      >
        <MediaCard
          :item="item"
          :type="type"
          :landscape="type !== 'series'"
          :panorama="panorama"
        />
      </slot>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import MediaCard from '@/components/media/MediaCard.vue'
import ChevronIcon from '@/components/icons/ChevronIcon.vue'
const props = defineProps({
  panorama: Boolean,
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  headingTag: { type: String, default: 'h2' },
  eyebrow: { type: String, default: '' },
  items: { type: Array, default: () => [] },
  type: { type: String, required: true },
  actionLabel: { type: String, default: null },
  actionTo: { type: [String, Object], default: null }
})
const track = ref(null)
const itemLabel = computed(() => props.type === 'person' ? 'people' : props.type === 'episode' ? 'episodes' : 'titles')
const atStart = ref(true)
const atEnd = ref(false)
const canScroll = ref(false)
let observer
function updateScroll () {
  const el = track.value
  if (!el) return
  canScroll.value = el.scrollWidth > el.clientWidth + 2
  atStart.value = el.scrollLeft <= 2
  atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
}
function scroll (direction) {
  track.value?.scrollBy({ left: direction * track.value.clientWidth * 0.85, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
onMounted(() => {
  observer = new ResizeObserver(updateScroll)
  observer.observe(track.value)
  updateScroll()
})
watch(() => props.items, async () => { await nextTick(); updateScroll() })
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped lang="sass">
.shelf
  min-width: 0
.heading
  display: flex
  align-items: center
  gap: 18px
  min-height: 36px
  margin-bottom: 10px
  h2, h3
    margin: 0
    font-size: clamp(1.1rem, 1.6vw, 1.5rem)
    letter-spacing: -0.025em
.heading-copy
  min-width: 0
.shelf-subtitle
  margin: 4px 0 0
  color: var(--color-text-muted)
  font-size: 0.78rem
.action-link
  display: inline-flex
  align-items: center
  gap: 4px
  color: var(--color-text-muted)
  font-size: 0.78rem
  white-space: nowrap
  &:hover
    color: white
.row-controls
  display: flex
  gap: 6px
  margin-left: auto
  button
    display: flex
    align-items: center
    justify-content: center
    width: 36px
    height: 32px
    padding: 0
    border: 1px solid #555
    border-radius: var(--radius-sm)
    background: #242424
    color: white
    line-height: 1
    cursor: pointer
    transition: background-color var(--motion-fast), transform var(--motion-fast) var(--ease-out), opacity var(--motion-base)
    &:hover:not(:disabled)
      background: #444
    &:active:not(:disabled)
      transform: scale(0.92)
    &:disabled
      opacity: 0.3
      cursor: default
.track
  display: grid
  grid-auto-flow: column
  grid-auto-columns: clamp(230px, 22vw, 360px)
  gap: 12px
  overflow-x: auto
  overscroll-behavior-x: contain
  scroll-snap-type: x mandatory
  scrollbar-width: none
  padding: 6px 2px 12px
  &::-webkit-scrollbar
    display: none
  > :deep(*)
    scroll-snap-align: start
  &.people-track, &:has(.media-card:not(.landscape))
    grid-auto-columns: clamp(150px, 14vw, 220px)
@media (max-width: 600px)
  .heading
    gap: 10px
    flex-wrap: wrap
  .action-link
    display: none
  .track
    grid-auto-columns: 72vw
  .row-controls button
    width: 32px

.panorama
  --cards: 5
  --gap: 16px
  .heading
    min-height: 44px
    margin-bottom: 4px
    h2
      font-size: clamp(1.3125rem, 1.7vw, 1.75rem)
      letter-spacing: -0.04em
      a:hover
        color: var(--color-brand-turquoise)
  .row-controls
    gap: 0
    margin-right: -12px
    button
      width: 44px
      height: 44px
      border: 0
      background: transparent
      &:hover:not(:disabled)
        color: var(--color-brand-turquoise)
  .track
    gap: var(--gap)
    padding-bottom: 8px
    &:has(.landscape)
      grid-auto-columns: calc((100% + var(--gap)) / var(--cards) - var(--gap))
  @media (max-width: 1130px)
    --cards: 4
  @media (max-width: 870px)
    --cards: 3
  @media (max-width: 760px)
    --cards: 2
    --gap: 12px
    .heading
      flex-wrap: nowrap
      gap: 4px
      margin-bottom: 0
      h2
        font-size: clamp(1rem, 4.85vw, 1.3125rem)
        overflow-wrap: anywhere
  @media (max-width: 360px)
    --gap: 10px
    .row-controls button:disabled
      display: none
</style>
