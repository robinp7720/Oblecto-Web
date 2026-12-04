<template>
  <div class="storage">
    <section class="settings-card">
      <h2 class="settings-title-plain">
        Library footprint
      </h2>
      <p
        v-if="overviewError"
        role="alert"
      >
        Could not load storage totals.
        <button
          class="btn"
          @click="loadOverview"
        >
          Retry totals
        </button>
      </p>
      <p
        v-else-if="!categories"
        role="status"
      >
        Loading storage totals…
      </p>
      <p v-else-if="!fileCount">
        No local media files have been indexed.
      </p>
      <template v-else>
        <div class="total">
          <strong>{{ fileCount === missingSize ? 'Size unknown' : formatBytes(totalBytes) }}</strong>
          <span>Known local storage · {{ filesLabel(fileCount) }} indexed</span>
        </div>
        <div
          v-if="totalBytes"
          class="distribution"
          aria-hidden="true"
        >
          <span
            v-for="group in breakdown"
            :key="group.category"
            :class="group.category"
            :style="{ width: percent(group.bytes, totalBytes) }"
          />
        </div>
        <ul class="legend">
          <li
            v-for="group in breakdown"
            :key="group.category"
            :class="group.category"
          >
            <span class="category-name"><i aria-hidden="true" />{{ group.label }}</span>
            <strong>{{ group.files === group.missingSize ? 'Size unknown' : formatBytes(group.bytes) }}</strong>
            <small>{{ filesLabel(group.files) }}<template v-if="totalBytes"> · {{ share(group.bytes) }} of known storage</template></small>
          </li>
        </ul>
        <p
          v-if="missingSize"
          class="note"
        >
          {{ filesLabel(missingSize) }} {{ missingSize === 1 ? 'has' : 'have' }} no recorded size.
        </p>
      </template>
    </section>

    <section class="settings-card">
      <h2 class="settings-title-plain">
        Usage by title
      </h2>
      <div class="toolbar">
        <div
          role="group"
          aria-label="Media type"
          class="switcher"
        >
          <button
            v-for="(label, value) in kinds"
            :key="value"
            :aria-pressed="kind === value"
            @click="selectKind(value)"
          >
            {{ label }}
          </button>
        </div>
        <input
          v-model="search"
          type="search"
          maxlength="255"
          :placeholder="'Search ' + kind"
          :aria-label="'Search ' + kind"
        >
      </div>
      <div
        v-if="series"
        class="filter"
      >
        <strong>{{ titleOf(series, 'series') }}</strong>
        <button
          class="text-button"
          @click="selectKind('episodes')"
        >
          Show all episodes
        </button>
      </div>
      <p
        v-if="rankingError"
        role="alert"
      >
        Could not load {{ kind }}.
        <button
          class="btn"
          @click="retry++"
        >
          Retry titles
        </button>
      </p>
      <p
        v-else-if="!ranking"
        role="status"
      >
        Loading {{ kind }}…
      </p>
      <p
        v-else-if="!ranking.items.length"
        role="status"
      >
        {{ query ? 'No matching titles.' : 'No ' + kind + ' with indexed local files.' }}
      </p>
      <template v-else>
        <p class="note">
          Largest first. Bars compare known sizes on this page.
        </p>
        <ol
          class="ranking"
          :start="offset + 1"
        >
          <li
            v-for="(row, index) in ranking.items"
            :key="row.id"
            :class="kind"
          >
            <span
              class="position"
              aria-hidden="true"
            >{{ offset + index + 1 }}</span>
            <div class="item">
              <div class="item-header">
                <button
                  v-if="kind === 'series'"
                  class="title text-button"
                  :aria-label="'View episodes of ' + titleOf(row, kind)"
                  @click="showEpisodes(row)"
                >
                  {{ titleOf(row, kind) }} <span aria-hidden="true">›</span>
                </button>
                <RouterLink
                  v-else
                  class="title"
                  :to="itemLocation(row)"
                >
                  {{ titleOf(row, kind) }}
                </RouterLink>
                <strong>{{ row.files === row.missingSize ? 'Size unknown' : formatBytes(row.bytes) }}</strong>
              </div>
              <small>
                <template v-if="kind === 'episodes'">{{ row.seriesName || 'Unknown series' }} · S{{ row.season }} E{{ row.episode }} · </template>
                {{ filesLabel(row.files) }}<template v-if="row.missingSize && row.files !== row.missingSize"> · {{ row.missingSize }} missing size</template>
              </small>
              <div
                class="track"
                aria-hidden="true"
              >
                <span :style="{ width: percent(row.bytes, ranking.items[0].bytes) }" />
              </div>
            </div>
          </li>
        </ol>
        <p class="note">
          A shared file counts once in each linked title and once in the library footprint.
        </p>
      </template>
      <nav
        v-if="offset || ranking?.nextOffset != null"
        class="pager"
        aria-label="Title pages"
      >
        <button
          class="btn"
          :disabled="!offset"
          @click="offsets.pop()"
        >
          Previous
        </button>
        <span v-if="ranking?.items.length">{{ offset + 1 }}–{{ offset + ranking.items.length }}</span>
        <button
          class="btn"
          :disabled="ranking?.nextOffset == null"
          @click="offsets.push(ranking.nextOffset)"
        >
          Next
        </button>
      </nav>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import oblectoClient from '@/oblectoClient'
import { formatBytes } from '@/utils/media'

const categories = ref(null)
const overviewError = ref(false)
const kinds = { series: 'Series', episodes: 'Episodes', movies: 'Movies' }
const labels = { movies: 'Movies', episodes: 'TV episodes', shared: 'Movies and TV (shared)', unmatched: 'Unmatched files' }
const breakdown = computed(() => Object.entries(labels).flatMap(([category, label]) => {
  const group = categories.value?.find(row => row.category === category)
  return group ? [{ ...group, label }] : []
}))
const sum = key => breakdown.value.reduce((n, row) => n + row[key], 0)
const totalBytes = computed(() => sum('bytes'))
const fileCount = computed(() => sum('files'))
const missingSize = computed(() => sum('missingSize'))
const percent = (n, total) => (total ? 100 * n / total : 0) + '%'
const share = bytes => (bytes / totalBytes.value).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 })
const filesLabel = n => n.toLocaleString() + (n === 1 ? ' file' : ' files')

async function loadOverview () {
  overviewError.value = false
  try {
    categories.value = (await oblectoClient.libraries.storageOverview()).categories
  } catch {
    overviewError.value = true
  }
}
onMounted(loadOverview)

const kind = ref('series')
const search = ref('')
const query = ref('')
const series = ref(null)
const offsets = ref([0])
const offset = computed(() => offsets.value.at(-1))
const retry = ref(0)
const ranking = ref(null)
const rankingError = ref(false)
const titleOf = (row, type) => row.title || ({ series: 'Series', movies: 'Movie', episodes: 'Episode' }[type] + ' #' + row.id)
const itemLocation = row => kind.value === 'episodes'
  ? { name: 'EpisodeInfo', params: { episodeId: row.id } }
  : { name: 'MovieInfo', params: { movieId: row.id } }

function selectKind (value) {
  kind.value = value
  series.value = null
  search.value = query.value = ''
  offsets.value = [0]
}
function showEpisodes (row) {
  selectKind('episodes')
  series.value = row
}
watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    if (query.value === value.trim()) return
    query.value = value.trim()
    offsets.value = [0]
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch([kind, query, series, offset, retry], async (_, __, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  ranking.value = null
  rankingError.value = false
  try {
    const data = await oblectoClient.libraries.storageTitles(kind.value, {
      offset: offset.value, q: query.value || undefined, seriesId: series.value?.id
    })
    if (current) ranking.value = data
  } catch {
    if (current) rankingError.value = true
  }
}, { immediate: true })
</script>

<style scoped lang="sass">
.storage
  min-width: 0
  .movies
    --bar-color: var(--color-brand-coral)
  .series, .episodes
    --bar-color: var(--color-brand-turquoise)
  .shared
    --bar-color: var(--color-warning)
  .unmatched
    --bar-color: var(--color-text-faint)
  small, .note, .total span, .position
    color: var(--color-text-muted)
  strong, .position
    font-variant-numeric: tabular-nums
  .note
    font-size: .85rem
    line-height: 1.5
    margin: 16px 0 0
.total
  display: grid
  gap: 4px
  strong
    font-size: clamp(2rem, 5vw, 3.25rem)
    line-height: 1.1
    letter-spacing: -.04em
.distribution, .track
  display: flex
  overflow: hidden
  border-radius: var(--radius-sm)
  background: var(--color-surface-hover)
  span
    background: var(--bar-color)
.distribution
  height: 24px
  margin: 20px 0
  span + span
    box-shadow: inset 1px 0 var(--color-surface)
.legend
  list-style: none
  display: flex
  flex-wrap: wrap
  gap: 16px 36px
  margin: 16px 0 0
  padding: 0
  li
    display: grid
    gap: 4px
  .category-name
    display: flex
    align-items: center
    gap: 7px
    font-size: .9rem
  i
    width: 10px
    height: 10px
    border-radius: 2px
    background: var(--bar-color)
.toolbar, .filter, .pager
  display: flex
  flex-wrap: wrap
  gap: 12px
  align-items: center
.toolbar
  justify-content: space-between
  input
    min-width: 0
    max-width: 100%
    padding: 9px 12px
    border: 1px solid var(--color-border-control)
    border-radius: var(--radius-sm)
    background: var(--color-bg-1)
    color: var(--color-text)
.switcher
  display: inline-flex
  background: var(--color-bg-1)
  padding: 3px
  border-radius: var(--radius-md)
  button
    border: 0
    padding: 9px 12px
    border-radius: var(--radius-sm)
    background: transparent
    color: var(--color-text-muted)
    cursor: pointer
    &[aria-pressed="true"]
      color: var(--color-text)
      background: var(--color-surface-hover)
      font-weight: bold
.ranking
  margin: 8px 0 0
  padding: 0
  list-style: none
  li
    display: flex
    gap: 12px
    padding: 12px 0
    border-bottom: 1px solid var(--color-border)
.position
  min-width: 2ch
  text-align: end
.item
  flex: 1
  min-width: 0
  small
    overflow-wrap: anywhere
.item-header
  display: flex
  gap: 8px
  align-items: baseline
  justify-content: space-between
  strong
    white-space: nowrap
.title
  font-weight: 600
  overflow-wrap: anywhere
  color: var(--color-text)
  text-decoration: none
.title:hover, .text-button:hover
  text-decoration: underline
.text-button
  padding: 0
  color: var(--color-brand-turquoise)
  font: inherit
  text-align: left
  border: 0
  background: transparent
  cursor: pointer
.track
  margin-top: 7px
  height: 5px
.filter, .pager
  margin-top: 16px
  overflow-wrap: anywhere
.pager
  justify-content: flex-end
</style>
