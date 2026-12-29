<template>
  <div class="home">
    <section
      v-if="spotlight"
      class="hero"
      :class="{ 'no-art': heroFailed || !heroImage }"
      aria-labelledby="spotlight-title"
      @touchstart.passive="touchStart = $event.touches.length === 1 ? $event.touches[0] : null"
      @touchend.passive="swipeTitle"
    >
      <img
        v-if="!heroFailed && heroImage"
        :key="heroImage"
        class="hero-backdrop"
        :class="{ loaded: heroLoaded }"
        :src="heroImage"
        alt=""
        fetchpriority="high"
        @load="heroLoaded = true"
        @error="failHeroImage"
      >
      <div class="hero-overlay" />
      <div class="hero-content motion-stagger">
        <span class="eyebrow">{{ heroLabel }}</span>
        <h1
          id="spotlight-title"
          class="hero-title"
          :class="{ short: shortTitle, wide: shortTitle && headline.length > 4, long: headline.length > 18 }"
          :aria-label="spotlightTitle"
          aria-live="polite"
        >
          {{ headline }}<span v-if="tagline">{{ tagline }}</span>
        </h1>
        <p
          v-if="spotlightSubtitle"
          class="hero-meta"
        >
          {{ spotlightSubtitle }}
        </p>
        <p
          v-if="spotlightOverview"
          class="hero-overview"
        >
          {{ spotlightOverview }}
        </p>
        <div
          class="hero-actions"
          :class="{ compact: playLabel.length > 12 }"
        >
          <PlaybackButton
            v-if="spotlight.type !== 'series'"
            :label="playLabel"
            @play="playSpotlight"
          />
          <RouterLink
            :to="spotlightRoute"
            class="secondary-button"
          >
            <span
              class="info-icon"
              aria-hidden="true"
            >i</span> More Info
          </RouterLink>
        </div>
        <div
          v-if="features.length > 1"
          class="feature-controls"
          role="group"
          aria-label="Featured titles"
          @keydown.left.prevent="stepTitle(-1)"
          @keydown.right.prevent="stepTitle(1)"
        >
          <button
            type="button"
            aria-label="Previous featured title"
            @click="stepTitle(-1)"
          >
            <ChevronIcon direction="left" />
          </button>
          <button
            v-for="(feature, index) in features"
            :key="feature.key"
            class="feature-dot"
            type="button"
            :aria-label="`Featured title ${index + 1} of ${features.length}`"
            :aria-current="index === featureIndex ? 'true' : undefined"
            @click="selectTitle(index)"
          />
          <button
            type="button"
            aria-label="Next featured title"
            @click="stepTitle(1)"
          >
            <ChevronIcon />
          </button>
        </div>
      </div>
    </section>

    <div
      v-if="homePending && !spotlight"
      class="loading-state"
      role="status"
    >
      <div class="skeleton-hero motion-skeleton" />
      <p>Finding your next great watch…</p>
    </div>
    <section
      v-else-if="!homePending && !mediaStore.home.error && !mediaStore.home.rails.length"
      class="welcome"
    >
      <span class="eyebrow">MAKE YOURSELF AT HOME</span>
      <h1>Your next favorite belongs here.</h1>
      <template v-if="canOpenPage('SettingsLibraries', authStore.can)">
        <p>Add your movies and TV shows to start watching.</p>
        <RouterLink
          :to="{ name: 'SettingsLibraries' }"
          class="primary-button"
        >
          Manage libraries
        </RouterLink>
      </template>
      <p v-else>
        Nothing has been added to this server yet. Your server admin can add movies and TV shows.
      </p>
    </section>

    <div class="home-shelves">
      <HomeLoadState />
      <MediaShelf
        v-for="section in mediaStore.home.rails"
        :key="section.id"
        panorama
        :title="section.title"
        :type="section.type"
        :items="section.items"
        :action-label="section.type === 'movie' ? 'Explore movies' : section.type === 'series' ? 'Explore shows' : null"
        :action-to="section.type === 'movie' ? { name: 'Library', params: { mediaType: 'movies' } } : { name: 'Library', params: { mediaType: 'series' } }"
      />
    </div>
  </div>
</template>

<script setup>
import ChevronIcon from '@/components/icons/ChevronIcon.vue'
import { useEpisodeSpoilers } from '@/composables/useEpisodeSpoilers'
import HomeLoadState from '@/components/media/HomeLoadState.vue'
import PlaybackButton from '@/components/remote/PlaybackButton.vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import MediaShelf from '@/components/media/MediaShelf.vue'
import { useMediaStore } from '@/stores/media'
import { useAuthStore } from '@/stores/auth'
import { canOpenPage } from '@/components/settings/registry'
import { titleForItem, subtitleForItem, playbackLabel } from '@/utils/media'

const mediaStore = useMediaStore()
const authStore = useAuthStore()
const store = useAppStore()
const heroFailed = ref(false)
const heroLoaded = ref(false)
const heroFallback = ref(false)
const homePending = computed(() => !Object.keys(mediaStore.home.sections).length || mediaStore.home.loading)
// Back on Home with its rows already loaded, refresh them quietly instead of
// announcing a load over shelves that are already on screen.
onMounted(() => { mediaStore.loadHome(null, { silent: Object.values(mediaStore.home.sections).some(section => section.settled) }) })
const features = computed(() => mediaStore.home.spotlights)
// Follow live watch history on the first slide. Keep an explicit choice by
// media identity across parallel shelf responses and progress updates.
const selectedKey = ref(null)
const featureIndex = computed(() => Math.max(0, features.value.findIndex(feature => feature.key === selectedKey.value)))
watch(features, entries => {
  if (!entries.some(entry => entry.key === selectedKey.value)) selectedKey.value = null
})
function selectTitle (index) {
  selectedKey.value = index ? features.value[index].key : null
}
function stepTitle (direction) {
  const count = features.value.length
  if (count > 1) selectTitle((featureIndex.value + direction + count) % count)
}
let touchStart
function swipeTitle (event) {
  if (!touchStart || event.touches.length) return
  const dx = event.changedTouches[0].clientX - touchStart.clientX
  const dy = event.changedTouches[0].clientY - touchStart.clientY
  if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) stepTitle(dx < 0 ? 1 : -1)
  touchStart = null
}
const spotlight = computed(() => {
  const value = features.value[featureIndex.value]
  return value ? { ...value, item: mediaStore.withProgress(value.type, value.item) } : null
})
const playLabel = computed(() => spotlight.value ? playbackLabel(spotlight.value.type, spotlight.value.item) : '')
const episode = computed(() => spotlight.value?.type === 'episode' ? spotlight.value.item : null)
const spoilers = useEpisodeSpoilers(episode)
const spotlightTitle = computed(() => {
  if (episode.value) return spoilers.title.value
  return spotlight.value ? titleForItem(spotlight.value.type, spotlight.value.item) : ''
})
// Give short film titles room to breathe without forcing longer names
// or episode titles into widely spaced capitals.
const splitTitle = computed(() => !episode.value && spotlightTitle.value.match(/^([^:]{1,6}): (.{1,16})$/))
const headline = computed(() => splitTitle.value?.[1] || spotlightTitle.value)
const tagline = computed(() => splitTitle.value?.[2])
const shortTitle = computed(() => !episode.value && headline.value.length <= 6)
const spotlightSubtitle = computed(() => spotlight.value ? subtitleForItem(spotlight.value.type, spotlight.value.item) : '')
const spotlightOverview = computed(() => episode.value ? spoilers.overview.value : spotlight.value?.item?.overview)
const heroLabel = computed(() => ({ resume: 'CONTINUE WATCHING', next: 'UP NEXT', new: 'NEW IN YOUR LIBRARY' })[spotlight.value?.context] || 'IN YOUR LIBRARY')
const heroPrimaryImage = computed(() => {
  if (!spotlight.value) return ''
  if (episode.value && spoilers.hidden.value) {
    const seriesId = episode.value.Series?.id || episode.value.seriesId
    return seriesId ? mediaStore.artworkUrl(store.host, 'series', seriesId, 'fanart', 'original') : ''
  }
  const { type, item } = spotlight.value
  return mediaStore.artworkUrl(store.host, type, item.id, type === 'episode' ? 'banner' : 'fanart', 'original')
})
const heroSecondaryImage = computed(() => {
  if (!spotlight.value) return ''
  if (spotlight.value.type === 'episode') {
    const seriesId = spotlight.value.item.Series?.id || spotlight.value.item.seriesId
    return seriesId ? mediaStore.artworkUrl(store.host, 'series', seriesId, 'poster', 'original') : ''
  }
  return mediaStore.artworkUrl(store.host, spotlight.value.type, spotlight.value.item.id, 'poster', 'original')
})
const heroImage = computed(() => heroFallback.value ? heroSecondaryImage.value : heroPrimaryImage.value)
watch(heroPrimaryImage, () => { heroFallback.value = false; heroFailed.value = false })
watch(heroImage, () => { heroFailed.value = false; heroLoaded.value = false })
function failHeroImage () {
  if (!heroFallback.value && heroSecondaryImage.value && heroSecondaryImage.value !== heroPrimaryImage.value) heroFallback.value = true
  else heroFailed.value = true
}
const spotlightRoute = computed(() => {
  if (!spotlight.value) return { name: 'Main' }
  if (spotlight.value.type === 'movie') return { name: 'MovieInfo', params: { movieId: spotlight.value.item.id } }
  if (spotlight.value.type === 'episode') return { name: 'EpisodeInfo', params: { episodeId: spotlight.value.item.id } }
  return { name: 'SeriesView', params: { seriesId: spotlight.value.item.id } }
})
function playSpotlight () {
  if (spotlight.value?.type === 'movie') store.playMovie(spotlight.value.item.id)
  if (spotlight.value?.type === 'episode') store.playEpisode(spotlight.value.item.id)
}
</script>

<style scoped lang="sass">
.home
  --edge: max(clamp(20px, 5vw, 80px), var(--safe-left), var(--safe-right))
  letter-spacing: normal
.hero
  position: relative
  isolation: isolate
  display: flex
  align-items: center
  min-height: calc(clamp(540px, 62vh, 810px) - var(--header-offset))
  padding: 44px var(--edge) 16px
.hero-backdrop, .hero-overlay
  position: absolute
  top: calc(-1 * var(--header-offset))
  left: 0
  z-index: -1
  width: 100%
  height: calc(100% + var(--header-offset) + 125px)
  pointer-events: none
.hero-backdrop
  object-fit: cover
  object-position: calc(50% + 14vw) max(-38px, 25%)
  transition: opacity var(--motion-slow)
  &:not(.loaded)
    opacity: 0
.hero-overlay
  background: linear-gradient(180deg, #070807c9, transparent 26%, transparent 55%, var(--color-bg-1) 98%), linear-gradient(90deg, #100f0f 14%, #08090ab5 37%, transparent 66%)
.hero-content
  width: min(460px, 48vw)
.eyebrow
  display: flex
  align-items: center
  gap: 12px
  font-size: 0.6875rem
  letter-spacing: 0.21em
  color: var(--color-text)
  &::before
    content: ''
    width: 30px
    height: 2px
    background: var(--color-brand-coral)
.hero-title
  font-size: clamp(3rem, 5vw, 5.5rem)
  line-height: 1.02
  letter-spacing: -0.045em
  margin: 20px 0
  text-wrap: balance
  overflow-wrap: anywhere
  text-shadow: 0 2px 24px #0005
  &.long
    font-size: clamp(2.2rem, 3.8vw, 4rem)
  &.short
    width: fit-content
    max-width: 100%
    font-weight: 400
    font-size: clamp(3rem, 6.6vw, 5.9rem)
    color: #ffefda
    letter-spacing: 0.32em
    text-indent: 0.32em
    margin-left: -0.32em
    text-transform: uppercase
    text-align: center
    &.wide
      font-size: clamp(2.6rem, 5.4vw, 4.7rem)
      letter-spacing: 0.12em
      text-indent: 0.12em
      margin-left: -0.12em
    span
      display: block
      margin-top: 12px
      font-size: 1rem
      line-height: 1.25
      letter-spacing: 0.48em
      text-indent: 0.48em
.hero-meta
  font-size: 0.875rem
  font-weight: 700
  line-height: 1.4
  overflow-wrap: anywhere
  color: var(--color-text)
  margin: 0
.hero-overview
  margin: 14px 0 0
  font-size: 1.0625rem
  line-height: 1.52
  display: -webkit-box
  -webkit-line-clamp: 3
  -webkit-box-orient: vertical
  overflow: hidden
  overflow-wrap: anywhere
  text-wrap: pretty
  text-shadow: 0 1px 4px #000
.hero-actions
  display: flex
  flex-wrap: wrap
  gap: 12px
  margin-top: 24px
.primary-button, .secondary-button
  display: inline-flex
  align-items: center
  justify-content: center
  gap: 10px
  padding: 10px 22px
  min-height: 48px
  border-radius: var(--radius-sm)
  font-weight: 700
  transition: transform var(--motion-fast) var(--ease-out), background-color var(--motion-fast)
  &:hover
    filter: brightness(1.2)
  &:active
    transform: scale(0.97)
.primary-button
  background: var(--color-brand-coral)
  color: #141414
.secondary-button
  border: 1px solid #fff4
  background: #464645e6
  color: white
.info-icon
  display: grid
  place-items: center
  border: 2px solid currentColor
  border-radius: 50%
  width: 20px
  height: 20px
  font-family: Georgia, serif
  line-height: 1
.feature-controls
  display: flex
  align-items: center
  margin: 17px 0 0 -15px
  button
    display: grid
    place-items: center
    width: 44px
    height: 44px
    padding: 0
    border: 0
    background: none
    color: var(--color-text)
    cursor: pointer
    &:hover
      color: var(--color-brand-turquoise)
  .feature-dot
    width: 24px
    &::before
      content: ''
      background: currentColor
      width: 6px
      height: 6px
      border-radius: 4px
    &[aria-current]::before
      background: var(--color-brand-coral)
      width: 20px
.home-shelves
  position: relative
  display: grid
  gap: 16px
  padding: 0 var(--edge)
.welcome
  margin: 50px var(--edge)
  padding: 50px 0
  h1
    font-size: clamp(2rem, 4vw, 3.5rem)
    letter-spacing: -0.03em
  p
    color: var(--color-text-muted)
    margin-bottom: 28px
.loading-state
  padding: 24px var(--edge)
  color: var(--color-text-muted)
.skeleton-hero
  height: 50vh
  border-radius: var(--radius-sm)
@media (min-width: 761px) and (max-width: 1280px)
  .hero-backdrop
    object-position: calc(50% + 20vw) 15%
  .hero-overlay
    background: linear-gradient(180deg, #070807c9, transparent 25%, transparent 48%, var(--color-bg-1) 92%), linear-gradient(90deg, #100f0f 20%, #08090abf 42%, transparent 72%)
  .hero-content
    max-width: 410px
  .hero-overview
    max-width: 40vw
    font-size: 1rem
@media (min-width: 761px) and (max-width: 950px)
  .hero-backdrop
    object-position: calc(50% + 21vw) top
    max-height: 78vw
    mask-image: linear-gradient(black 55%, transparent 95%)
@media (max-width: 760px)
  .home
    --edge: max(20px, var(--safe-left), var(--safe-right))
  .hero
    min-height: calc(clamp(465px, 59svh, 580px) - 100px)
    padding: 110px var(--edge) 7px
    align-items: flex-end
    justify-content: center
    text-align: center
    &.no-art
      padding-top: 24px
      min-height: 360px
      align-items: center
  .hero-content
    width: min(100%, 480px)
    min-width: 0
  .hero-backdrop, .hero-overlay
    top: -50px
    height: calc(100% + 50px)
  .hero-backdrop
    object-position: 55% top
  .hero-overlay
    background: linear-gradient(var(--color-bg-1), #10101099 9%, transparent 23%, #0009 42%, #101010ed 75%, var(--color-bg-1) 98%)
  .hero-title
    font-size: clamp(2.4rem, 10vw, 4rem)
    margin: 16px auto
    &.short
      margin-left: auto
      font-size: clamp(3rem, 16vw, 4.75rem)
      &.wide
        margin-left: auto
        font-size: clamp(2rem, 12vw, 4rem)
      span
        font-size: 0.75rem
    &.long
      font-size: clamp(1.8rem, 7vw, 2.8rem)
  .eyebrow, .hero-actions, .feature-controls
    justify-content: center
  .eyebrow
    font-size: 0.625rem
    &::before
      display: none
  .hero-meta
    font-size: 0.8125rem
  .hero-overview
    display: none
  .hero-content:not(:has(.feature-controls))
    padding-bottom: 20px
  .hero-actions
    margin-top: 20px
    gap: 10px
  .secondary-button
    font-size: 0.9375rem
    padding: 10px 15px
  .feature-controls
    margin: 5px 0 0
    button:not(.feature-dot)
      display: none
  .home-shelves
    gap: 8px
@media (max-width: 1280px)
  .hero-actions.compact
    gap: 8px
    :deep(.play), .secondary-button
      font-size: 0.875rem
      padding-inline: 10px
      gap: 6px
@media (max-width: 400px)
  .hero-actions.compact .info-icon
    display: none
@media (max-width: 360px)
  .home
    --edge: max(14px, var(--safe-left), var(--safe-right))
  .secondary-button
    padding: 10px
</style>
