<template>
  <template v-if="auth.can('libraries.manage')">
    <button
      type="button"
      class="menu-action"
      @click="$emit('open'); open = true"
    >
      Manage artwork
    </button>
    <Teleport to="body">
      <AppDialog
        :open="open"
        title="Manage artwork"
        :subtitle="title"
        size="lg"
        :autofocus-field="false"
        @close="open = false"
        @submit="apply"
      >
        <div
          v-if="open"
          class="manager"
          :class="{ portrait: kind === 'poster' }"
        >
          <div
            v-if="type !== 'episode'"
            class="tools"
          >
            <button
              v-for="(label, value) in kinds"
              :key="value"
              type="button"
              class="btn"
              :aria-pressed="kind === value"
              :disabled="saving"
              @click="kind = value"
            >
              {{ label }}
            </button>
          </div>
          <div class="summary">
            <img
              v-if="preview || data?.current"
              :src="preview || currentUrl"
              :alt="preview ? 'Upload preview' : 'Current artwork'"
            >
            <div>
              <strong>{{ file?.name || currentLabel }}</strong>
              <p>{{ kind === 'poster' ? 'Portrait, such as 2:3' : 'Landscape, such as 16:9' }} · Up to 25 MB</p>
              <div class="tools">
                <input
                  ref="picker"
                  hidden
                  type="file"
                  accept="image/*"
                  @change="pick"
                >
                <button
                  type="button"
                  class="btn"
                  :disabled="saving"
                  @click="picker.click()"
                >
                  Upload image
                </button>
                <button
                  v-if="data?.current && !file"
                  type="button"
                  class="btn btn-destructive"
                  :disabled="saving"
                  @click="remove"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
          <p v-if="data">
            Automatic selection prefers {{ data.policy.languages.join(' → ') }}, then untagged images{{ data.policy.allowOtherLanguages ? ', then other languages' : '' }}.
            Manual choices stay in place during maintenance.
          </p>
          <div class="tools">
            <button
              type="button"
              class="btn"
              :aria-pressed="choice === 'automatic'"
              :disabled="saving || !candidates.some(image => image.eligible)"
              @click="choose('automatic')"
            >
              Use automatic selection
            </button>
            <select
              v-if="candidates.length"
              v-model="filter"
              aria-label="Filter by artwork language"
              :disabled="saving"
              @change="choose('')"
            >
              <option value="all">
                All languages
              </option>
              <option
                v-for="lang in languages"
                :key="lang"
                :value="lang"
              >
                {{ languageLabel(lang) }}
              </option>
            </select>
            <button
              class="btn"
              type="button"
              :disabled="saving || loading"
              @click="load"
            >
              {{ data?.failed.length || error ? 'Retry lookup' : 'Refresh' }}
            </button>
          </div>
          <p
            v-if="loading"
            role="status"
          >
            Looking for artwork…
          </p>
          <p v-if="data?.failed.length">
            Could not reach {{ data.failed.join(', ') }}.
          </p>
          <p v-if="data && !candidates.length">
            No images found. You can upload one instead.
          </p>
          <div class="gallery">
            <button
              v-for="(image, index) in filtered"
              :key="image.id"
              type="button"
              :aria-pressed="choice === image.id"
              :disabled="saving"
              @click="choose(image.id)"
            >
              <img
                :src="image.preview"
                :alt="'Option ' + (index + 1)"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="retryPreview($event, image)"
              >
              <strong>{{ image.provider }} · {{ image.language || 'Untagged' }}</strong>
              <span v-if="image.width && image.height">{{ image.width }} × {{ image.height }}</span>
              <span v-if="image.id === data.current?.id">Current</span>
              <span v-else-if="!image.eligible">Manual only</span>
            </button>
          </div>
        </div>
        <template #status>
          <span
            v-if="error"
            class="form-error"
            role="alert"
          >{{ error }}</span>
          <span
            v-else
            role="status"
          >{{ saving ? 'Saving…' : selectionLabel }}</span>
        </template>
        <template #footer>
          <button
            type="submit"
            class="btn btn-primary"
            :disabled="saving || (!choice && !file)"
          >
            Apply {{ kind === 'fanart' ? 'backdrop' : kind }}
          </button>
        </template>
      </AppDialog>
    </Teleport>
  </template>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppDialog from '@/components/system/AppDialog.vue'
import { confirm } from '@/composables/useConfirm'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useMediaStore } from '@/stores/media'
import client from '@/oblectoClient'

const props = defineProps({
  type: { type: String, required: true },
  id: { type: [Number, String], required: true },
  title: { type: String, default: '' }
})
defineEmits(['open'])
const auth = useAuthStore()
const store = useAppStore()
const media = useMediaStore()
const kinds = { poster: 'Poster', fanart: 'Backdrop' }
const kind = ref(props.type === 'episode' ? 'banner' : 'poster')
const open = ref(false)
const data = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const filter = ref('all')
const choice = ref('')
const file = ref(null)
const picker = ref(null)
const preview = ref('')
const candidates = computed(() => data.value?.candidates || [])
const languageNames = new Intl.DisplayNames(['en'], { type: 'language' })
function languageLabel (code) {
  return code === 'Untagged' ? code : languageNames.of(code) + ' (' + code + ')'
}
function retryPreview (event, image) {
  if (image.url && event.target.src !== image.url) event.target.src = image.url
}
const languages = computed(() => [...new Set(candidates.value.map(image => image.language || 'Untagged'))])
const filtered = computed(() => candidates.value.filter(image => filter.value === 'all' || (image.language || 'Untagged') === filter.value))
const currentUrl = computed(() => media.artworkUrl(store.host, props.type, props.id, kind.value, 'medium'))
const currentLabel = computed(() => {
  const current = data.value?.current
  if (!current) return data.value ? 'No current artwork' : 'Library artwork'
  if (current.mode === 'upload') return 'Uploaded image'
  if (current.mode === 'legacy') return 'Existing image · Source unknown'
  return [current.mode === 'automatic' ? 'Automatic' : 'Manual', current.provider, current.language || 'Untagged'].join(' · ')
})
const selectionLabel = computed(() => {
  if (file.value) return 'Upload selected'
  if (choice.value === 'automatic') return 'Automatic selection'
  const image = candidates.value.find(image => image.id === choice.value)
  return image ? image.provider + ' · ' + (image.language || 'Untagged') : ''
})

let request = 0
watch([open, kind], load)
onBeforeUnmount(() => { request++; choose('') })

function choose (id) {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  file.value = null
  choice.value = id
  error.value = ''
}
function pick (event) {
  const selected = event.target.files[0]
  event.target.value = ''
  if (!selected) return
  choose('')
  if (selected.size > 25 * 1024 * 1024) { error.value = 'Choose an image under 25 MB.'; return }
  file.value = selected
  preview.value = URL.createObjectURL(selected)
}
async function load () {
  const token = ++request
  choose('')
  data.value = null
  filter.value = 'all'
  if (!open.value) return
  loading.value = true
  try {
    const result = await client.artwork.candidates(props.type, props.id, kind.value)
    if (!Array.isArray(result?.candidates) || !result.policy || !Array.isArray(result.failed)) throw new Error('Invalid artwork response')
    if (token === request) data.value = result
  } catch {
    if (token === request) error.value = 'Could not load artwork. Retry or upload an image.'
  } finally { if (token === request) loading.value = false }
}
async function save (action) {
  if (saving.value) return
  const token = request
  saving.value = true
  error.value = ''
  try {
    await action()
    media.libraryEvent({ event: 'artwork', type: props.type, id: props.id })
    if (token === request) open.value = false
  } catch (reason) {
    if (token === request) error.value = reason.response?.data?.message || 'Could not save artwork. Try again.'
  } finally { saving.value = false }
}
function apply () {
  if (file.value) return save(() => client.artwork.upload(props.type, props.id, kind.value, file.value))
  if (choice.value) return save(() => client.artwork.select(props.type, props.id, kind.value, choice.value))
}
async function remove () {
  if (await confirm({
    title: 'Remove this image for everyone?',
    message: 'This deletes the original and resized copies. Artwork maintenance can download a replacement.',
    confirmLabel: 'Remove image', destructive: true
  })) await save(() => client.artwork.remove(props.type, props.id, kind.value))
}
</script>

<style scoped lang="sass">
.manager
  display: grid
  gap: 16px
  font-size: .9rem
  line-height: 1.5
  overflow-wrap: anywhere
  p
    margin: 0
    color: var(--color-text-muted)
  [aria-pressed="true"]
    border-color: var(--color-accent)
    box-shadow: inset 0 0 0 1px var(--color-accent)
    color: var(--color-accent)
  img
    display: block
    width: 100%
    aspect-ratio: 16 / 9
    object-fit: contain
    border-radius: var(--radius-sm)
    background: var(--color-surface)
  &.portrait img
    aspect-ratio: 2 / 3
  &.portrait .gallery
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr))
  &.portrait .summary img
    width: 80px
.summary, .tools
  display: flex
  align-items: center
  flex-wrap: wrap
  gap: 8px
  .btn, select
    padding: 10px 12px
    min-height: 42px
  select
    background: var(--color-surface)
    color: var(--color-text)
    border: 1px solid var(--color-border)
    border-radius: var(--radius-sm)
.summary
  gap: 16px
  > div
    flex: 1 1 180px
  img
    width: 160px
  p
    margin: 4px 0 12px
.gallery
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr))
  gap: 12px
  button
    display: flex
    flex-direction: column
    align-items: flex-start
    gap: 4px
    padding: 6px
    border-radius: var(--radius-sm)
    border: 1px solid var(--color-border)
    color: var(--color-text)
    background: var(--color-surface)
    font-size: .8rem
    cursor: pointer
    &:hover
      background: var(--color-surface-hover)
  span
    color: var(--color-text-muted)
</style>
