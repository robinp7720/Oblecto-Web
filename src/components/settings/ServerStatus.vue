<template>
  <div class="server-status">
    <!-- Active Sessions Section -->
    <div class="settings-card">
      <div class="settings-header-row">
        <h2 class="settings-title-plain">
          Active Sessions
        </h2>
        <div class="header-actions">
          <SaveState :state="status" />
          <button
            type="button"
            class="btn"
            :disabled="status.status === 'busy'"
            @click="refresh"
          >
            <font-awesome-icon icon="sync" /> Refresh
          </button>
        </div>
      </div>

      <div class="status-grid">
        <div
          v-for="session in sessions"
          :key="session.sessionId"
          class="status-card"
        >
          <div class="card-header">
            <div class="card-title">
              <font-awesome-icon icon="play-circle" />
              <span :title="`File ${session.file.id}`">{{ session.file.name ? `${session.file.name}${session.file.extension ? `.${session.file.extension}` : ''}` : `File ${session.file.id}` }}</span>
            </div>
            <span :class="['status-badge', session.state]">{{ session.state }}</span>
          </div>

          <div class="card-body">
            <div class="info-row">
              <span class="label">Session ID:</span>
              <span class="value monospace">{{ session.sessionId.substring(0, 8) }}...</span>
            </div>
            <div class="info-row">
              <span class="label">Output:</span>
              <span class="value">{{ session.output.format }} ({{ session.output.videoCodec }}/{{ session.output.audioCodec }})</span>
            </div>
            <div class="info-row">
              <span class="label">Playback:</span>
              <span class="value">{{ session.method }}</span>
            </div>
            <div class="info-row">
              <span class="label">Queued jobs:</span>
              <span class="value">{{ session.queueDepth }}</span>
            </div>
            <div class="info-row">
              <span class="label">Startup:</span><span class="value">{{ session.startupMs === null ? 'Preparing' : `${session.startupMs} ms` }}</span>
            </div>
            <template v-if="session.timings">
              <div class="info-row">
                <span class="label">Preparation:</span><span class="value">{{ Math.round(session.timings.preparationMs) }} ms</span>
              </div>
              <div class="info-row">
                <span class="label">Probe / plan:</span><span class="value">{{ Math.round(session.timings.probeMs) }} / {{ Math.round(session.timings.planMs) }} ms</span>
              </div>
              <div class="info-row">
                <span class="label">Browser start:</span><span class="value">{{ session.timings.firstPlaybackMs === null ? 'Not reported' : `${session.timings.firstPlaybackMs} ms` }}</span>
              </div>
            </template>
            <div class="info-row">
              <span class="label">Buffering:</span><span class="value">{{ session.bufferingReports }}</span>
            </div>
            <template v-if="session.delivery">
              <div class="info-row">
                <span class="label">Buffered / stalled:</span><span class="value">{{ session.delivery.bufferedSeconds.toFixed(1) }} s / {{ (session.delivery.rebufferDurationMs / 1000).toFixed(1) }} s</span>
              </div>
              <div class="info-row">
                <span class="label">Queue / generation:</span><span class="value">{{ Math.round(session.delivery.queueWaitMs) }} / {{ Math.round(session.delivery.generationMs) }} ms</span>
              </div>
            </template>
            <div
              v-if="session.videoEncoder"
              class="info-row"
            >
              <span class="label">Video encoder:</span><span class="value">{{ session.videoEncoder }}</span>
            </div>
            <div class="info-row">
              <span class="label">Encoding:</span><span class="value">{{ session.encodingSpeed ? `${session.encodingSpeed.toFixed(1)}×` : '—' }}</span>
            </div>
            <div
              v-if="session.failure"
              class="info-row"
            >
              <span class="label">Last error:</span><span class="value">{{ session.failure }}</span>
            </div>
          </div>
        </div>

        <div
          v-if="!sessions || sessions.length === 0"
          class="empty-state"
        >
          <font-awesome-icon
            icon="film"
            class="empty-icon"
          />
          <p>No active streaming sessions</p>
        </div>
      </div>
    </div>

    <!-- Connected Clients Section -->
    <div class="settings-card">
      <div class="settings-header-row">
        <h2 class="settings-title-plain">
          Connected Clients
        </h2>
      </div>

      <div class="status-grid">
        <div
          v-for="client in clients"
          :key="client.deviceId"
          class="status-card"
        >
          <div class="card-header">
            <div class="card-title">
              <font-awesome-icon icon="desktop" />
              <span>{{ client.name }}</span>
            </div>
            <span
              v-if="client.capabilities.includes('playback')"
              class="user-badge"
            >
              <font-awesome-icon icon="play-circle" /> Playback
            </span>
          </div>

          <div class="card-body">
            <div class="info-row">
              <span class="label">Device ID:</span>
              <span class="value monospace">{{ client.deviceId }}</span>
            </div>
            <div class="info-row">
              <span class="label">Connected:</span>
              <span class="value">{{ formatDate(client.connectedAt) }}</span>
            </div>

            <div
              v-if="hasActivity(client)"
              class="activity-section"
            >
              <div class="divider" />
              <div class="activity-title">
                Now Playing
              </div>
              <div class="activity-item">
                <font-awesome-icon :icon="client.state.media.kind === 'movie' ? 'film' : 'tv'" />
                {{ client.state.media.title || client.state.media.kind }}
                <div class="progress-bar">
                  <div
                    class="progress-fill"
                    :style="{ width: progressOf(client) + '%' }"
                  />
                </div>
              </div>
            </div>
            <div
              v-else
              class="activity-section idle"
            >
              <span class="idle-text">Idle</span>
            </div>
          </div>
        </div>

        <div
          v-if="!clients || clients.length === 0"
          class="empty-state"
        >
          <font-awesome-icon
            icon="users"
            class="empty-icon"
          />
          <p>No clients connected</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
  import FontAwesomeIcon from '@fortawesome/vue-fontawesome'
  import faSync from '@fortawesome/fontawesome-free-solid/faSync'
  import faPlayCircle from '@fortawesome/fontawesome-free-solid/faPlayCircle'
  import faDesktop from '@fortawesome/fontawesome-free-solid/faDesktop'
  import faFilm from '@fortawesome/fontawesome-free-solid/faFilm'
  import faTv from '@fortawesome/fontawesome-free-solid/faTv'
  import fontawesome from '@fortawesome/fontawesome'
  import oblectoClient from '@/oblectoClient'
  import moment from 'moment'
  import SaveState from '@/components/system/SaveState.vue'
  import { createSaveState } from '@/composables/useSaveState'

  fontawesome.library.add(faSync, faPlayCircle, faDesktop, faFilm, faTv)

  export default {
    name: 'ServerStatus',
    components: {
      FontAwesomeIcon,
      SaveState
    },
    data () {
      return {
        sessions: [],
        clients: [],
        status: createSaveState()
      }
    },
    async created () {
      await this.refresh()
    },
    // Sessions change by the second; while the page is open and in view it
    // keeps itself current rather than waiting for Refresh.
    mounted () {
      this.poll = window.setInterval(() => {
        if (document.visibilityState === 'visible' && this.status.status !== 'busy') void this.refresh({ quiet: true })
      }, 5000)
    },
    beforeUnmount () {
      window.clearInterval(this.poll)
    },
    methods: {
      async refresh ({ quiet = false } = {}) {
        // The automatic refresh says nothing unless it fails.
        if (quiet) {
          try {
            const [sessions, clients] = await Promise.all([oblectoClient.status.getSessions(), oblectoClient.status.getClients()])
            this.sessions = sessions
            this.clients = clients
          } catch {
            this.status.fail('Could not fetch server status')
          }
          return
        }
        // An empty `ok` keeps a successful refresh silent; only failure is news.
        await this.status.run(
          async () => {
            this.sessions = await oblectoClient.status.getSessions()
            this.clients = await oblectoClient.status.getClients()
          },
          { busy: 'Refreshing…', ok: '', error: 'Could not fetch server status' }
        )
      },
      getFileName (path) {
        if (!path) return 'Unknown File'
        return path.split(/[/\\]/).pop()
      },
      formatDate (date) {
        return moment(date).fromNow()
      },
      hasActivity (client) {
        return Boolean(client.state && client.state.status !== 'idle' && client.state.media)
      },
      progressOf (client) {
        const state = client.state

        if (!state || !state.duration) return 0

        return Math.min(100, Math.max(0, (state.position / state.duration) * 100))
      }
    }
  }
</script>

<style scoped lang="sass">
.header-actions
  display: flex
  align-items: center
  gap: 14px

.status-grid
  display: grid
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr))
  gap: 20px
  margin-top: 15px

.status-card
  background: rgba(255, 255, 255, 0.05)
  border-radius: var(--radius-lg)
  overflow: hidden
  border: 1px solid rgba(255, 255, 255, 0.1)

.card-header
  background: rgba(0, 0, 0, 0.2)
  padding: 12px 15px
  display: flex
  justify-content: space-between
  align-items: center
  border-bottom: 1px solid rgba(255, 255, 255, 0.05)

.card-title
  font-weight: 600
  display: flex
  align-items: center
  gap: 8px
  overflow: hidden

  span
    white-space: nowrap
    overflow: hidden
    text-overflow: ellipsis
    max-width: 180px

.card-body
  padding: 15px

.info-row
  display: flex
  justify-content: space-between
  margin-bottom: 8px
  font-size: 0.9em

  .label
    color: var(--color-text-muted)

  .value
    color: var(--color-text)
    font-weight: 500

    &.monospace
      font-family: monospace
      font-size: 0.9em

.status-badge
  font-size: 0.75em
  padding: 2px 8px
  border-radius: 999px
  text-transform: uppercase
  font-weight: bold

  &.streaming, &.playing
    background: var(--color-success-soft)
    color: var(--color-success)

  &.idle, &.paused
    background: var(--color-warning-soft)
    color: var(--color-warning)

  &.transcoding
    background: var(--color-info-soft)
    color: var(--color-info)

.user-badge
  font-size: 0.85em
  color: var(--color-text-muted)
  display: flex
  align-items: center
  gap: 5px

.empty-state
  grid-column: 1 / -1
  padding: 40px
  text-align: center
  color: var(--color-text-faint)
  background: rgba(0, 0, 0, 0.1)
  border-radius: var(--radius-lg)

  .empty-icon
    font-size: 2em
    margin-bottom: 10px
    opacity: 0.5

  p
    margin: 0

.activity-section
  margin-top: 10px

  &.idle
    text-align: center
    padding-top: 5px

    .idle-text
      color: var(--color-text-faint)
      font-size: 0.85em
      font-style: italic

.divider
  height: 1px
  background: rgba(255, 255, 255, 0.1)
  margin: 10px 0

.activity-title
  font-size: 0.8em
  text-transform: uppercase
  color: var(--color-text-faint)
  margin-bottom: 8px
  letter-spacing: 0.5px

.activity-item
  font-size: 0.9em
  display: flex
  flex-direction: column
  gap: 5px

.progress-bar
  height: 4px
  background: rgba(255, 255, 255, 0.1)
  border-radius: 2px
  overflow: hidden
  margin-top: 2px

  .progress-fill
    height: 100%
    background: var(--color-accent)
    transition: width 0.3s ease
</style>
