<template>
  <div class="wrapper">
    <fieldset
      class="settings-fields"
      :disabled="!form.ready"
    >
      <div class="settings-card">
        <h2 class="settings-section-title">
          Automatic selection
        </h2>
        <p class="settings-description">
          All viewers see the same artwork. Oblecto checks the languages in order across providers, then tries images with no language tag.
        </p>
        <div class="form-group">
          <label for="setting-artwork-languages">Preferred artwork languages</label>
          <input
            id="setting-artwork-languages"
            v-model="languages"
            type="text"
            autocapitalize="off"
            spellcheck="false"
            placeholder="fr, en"
            :aria-invalid="Boolean(form.fields['artwork.languages'])"
            aria-describedby="language-hint language-error"
            @change="checkSettings"
          >
          <p
            id="language-hint"
            class="form-hint"
          >
            Enter up to 10 comma-separated codes. For example, pt-BR, es prefers Brazilian Portuguese, then other Portuguese images, then Spanish.
          </p>
          <p
            v-if="form.fields['artwork.languages']"
            id="language-error"
            class="form-error"
          >
            {{ form.fields['artwork.languages'] }}
          </p>
        </div>
        <div class="setting-row">
          <label class="checkbox-container">
            Allow other languages as a last resort
            <input
              id="setting-artwork-allowOtherLanguages"
              v-model="artwork.allowOtherLanguages"
              type="checkbox"
              @change="saveField('artwork.allowOtherLanguages')"
            >
            <span class="checkmark" />
          </label>
        </div>
        <p class="form-hint">
          After saving, run artwork maintenance to apply new preferences to automatic choices.
          To change an upload, a manual choice or an older image, open the title’s More actions menu and choose Manage artwork.
        </p>
      </div>
      <div class="settings-card">
        <h2 class="settings-section-title">
          Asset storage
        </h2>
        <p class="settings-description">
          These folders are on the server. Relative paths start from its working directory. Changing a folder does not move existing files.
        </p>
        <div
          v-for="(label, field) in folders"
          :key="field"
          class="form-group"
        >
          <label :for="'setting-assets-' + field">{{ label }} folder</label>
          <input
            :id="'setting-assets-' + field"
            v-model="assets[field]"
            :aria-invalid="Boolean(form.fields['assets.' + field])"
            :aria-describedby="'setting-assets-' + field + '-error'"
            type="text"
            @change="checkSettings"
          >
          <p
            v-if="form.fields['assets.' + field]"
            :id="'setting-assets-' + field + '-error'"
            class="form-error"
          >
            {{ form.fields['assets.' + field] }}
          </p>
        </div>
      </div>
      <div class="settings-card">
        <h2 class="settings-section-title">
          Image resizing
        </h2>
        <p class="settings-description">
          Set target widths in pixels. Artwork maintenance rebuilds missing or incorrectly sized copies from the original.
        </p>
        <template
          v-for="(title, kind) in kinds"
          :key="kind"
        >
          <h3>{{ title }}</h3>
          <div class="resize-grid">
            <div
              v-for="(label, size) in sizes"
              :key="size"
              class="form-group"
            >
              <label :for="`setting-artwork-${kind}-${size}`">{{ label }} {{ kind }} width</label>
              <input
                :id="`setting-artwork-${kind}-${size}`"
                v-model.number="artwork[kind][size]"
                :aria-invalid="Boolean(form.fields[`artwork.${kind}.${size}`])"
                :aria-describedby="`setting-artwork-${kind}-${size}-error`"
                type="number"
                min="1"
                @change="checkSettings"
              >
              <p
                v-if="form.fields[`artwork.${kind}.${size}`]"
                :id="`setting-artwork-${kind}-${size}-error`"
                class="form-error"
              >
                {{ form.fields[`artwork.${kind}.${size}`] }}
              </p>
            </div>
          </div>
        </template>
      </div>
    </fieldset>
    <SettingsFormStatus
      :state="save"
      :form="form"
      :dirty="settingsDirty"
      @retry="retrySettings"
      @revert="revertSettings"
      @save="saveSettings()"
    />
  </div>
</template>

<script>
import SettingsFormStatus from '@/components/settings/SettingsFormStatus.vue'
import { settingsForm } from '@/composables/settingsForm'

export default {
  name: 'ArtworkSettings',
  components: { SettingsFormStatus },
  mixins: [settingsForm({ assets: 'assets', artwork: 'artwork' })],
  data: () => ({
    folders: {
      showPosterLocation: 'TV show poster', showFanartLocation: 'TV show fanart',
      episodeBannerLocation: 'Episode banner', moviePosterLocation: 'Movie poster', movieFanartLocation: 'Movie fanart'
    },
    kinds: { poster: 'Posters', fanart: 'Fanart', banner: 'Episode banners' },
    sizes: { small: 'Small', medium: 'Medium', large: 'Large' },
    assets: {},
    artwork: { languages: ['en'], allowOtherLanguages: false, poster: {}, fanart: {}, banner: {} }
  }),
  computed: {
    languages: {
      get () { return this.artwork.languages.join(', ') },
      set (value) { this.artwork.languages = value.split(',').map(tag => tag.trim()) }
    }
  },
  created () { this.loadSettings() }
}
</script>
