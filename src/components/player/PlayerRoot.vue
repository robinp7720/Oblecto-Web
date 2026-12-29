<template>
  <div
    v-if="hasPlayback"
    ref="root"
    class="player-root"
    :data-mode="modeName"
    :role="isMini ? undefined : 'dialog'"
    :aria-modal="isMini ? undefined : 'true'"
    :aria-label="isMini ? undefined : `Player: ${title}`"
    tabindex="-1"
  >
    <div
      ref="stage"
      class="stage"
    >
      <video
        ref="videoEl"
        crossorigin="anonymous"
        playsinline
      />

      <div
        v-if="!isMini"
        class="player-surfaces"
        :inert="watchingPrompt"
        @pointermove="$event.pointerType === 'mouse' && visibility.notifyActivity()"
      >
        <PlayerGestureLayer
          ref="gestureLayer"
          :handlers="gestures.handlers"
          :ripple="gestures.ripple.value"
          :volume-hud="gestures.volumeHud.value"
          :announcement="announcement"
        />

        <PlayerBuffering
          :active="loading && !playbackError"
          :reduced-motion="env.reducedMotion.value"
        />

        <PlayerError
          v-if="playbackError"
          :message="playbackError"
          :can-choose-source="files.length > 1"
          @retry="retry"
          @choose-source="openSettings"
        />

        <PlayerOverlay
          :visible="chromeVisible && !ended"
          :title="title"
          :subtitle="subtitle"
          :can-view-show="playing.type === 'episode'"
          :paused="paused"
          :current-time="video.currentTime.value"
          :duration="duration"
          :buffered-end="video.bufferedEnd.value"
          :scrub-position="scrubPreview"
          :chapters="chapters"
          :trickplay="trickplay"
          :volume="video.volume.value"
          :muted="video.muted.value"
          :volume-supported="env.volumeSupported.value"
          :playback-rate="video.playbackRate.value"
          :subtitles-on="subtitlesShowing"
          :subtitles-available="subtitleStreams.length > 0"
          :menu-page="menuPage"
          :audio-available="audioStreams.length > 0"
          :pip-supported="env.pipSupported.value"
          :fullscreen-supported="env.fullscreenSupported.value"
          :is-fullscreen="isFullscreenMode"
          :compact="env.narrow.value"
          @activity="visibility.notifyActivity"
          @minimize="setMode(ScreenFormats.SMALL)"
          @pip="enterPip"
          @stop="stopPlaying"
          @view-show="viewShow"
          @toggle-play="togglePlay"
          @seek-by="seekBy"
          @scrub-start="onScrubStart"
          @scrub="onScrub"
          @scrub-end="onScrubEnd"
          @set-volume="video.setVolume"
          @toggle-mute="video.toggleMute"
          @cycle-rate="cycleRate"
          @toggle-menu="toggleMenu"
          @toggle-fullscreen="toggleFullscreen"
        >
          <template #settings>
            <PlayerSettingsSurface
              :open="Boolean(menuPage)"
              :page="menuPage"
              :anchor="menuAnchor"
              :sheet="useSheet"
              @close="menuPage = null"
            >
              <PlayerSettingsPanel
                :page="menuPage"
                :files="files"
                :file-index="playingFileId"
                :quality="selectedQuality"
                :quality-options="qualityOptions"
                :audio-streams="audioStreams"
                :audio-index="selectedAudioStreamIndex"
                :subtitle-streams="subtitleStreams"
                :subtitle-index="selectedSubtitleStreamIndex"
                :subtitle-mode="subtitleMode"
                :playback-rate="video.playbackRate.value"
                :speed-options="speedOptions"
                :keyboard="!env.coarsePointer.value"
                :chapters="chapters"
                :current-time="video.currentTime.value"
                @navigate="menuPage = $event"
                @select-chapter="seekToChapter"
                @select-quality="selectQuality"
                @select-file="changeFileId"
                @select-audio="selectAudioStream"
                @select-subtitle="selectSubtitleTrack"
                @set-subtitle-mode="setSubtitleMode"
                @set-rate="video.setRate"
                @show-shortcuts="menuPage = null; shortcutsOpen = true"
              />
            </PlayerSettingsSurface>
          </template>
        </PlayerOverlay>

        <div
          v-if="resumedFrom !== null && !ended"
          class="resumed"
          role="status"
        >
          <span>Resumed from {{ formatSeconds(resumedFrom) }}</span>
          <button
            type="button"
            @click="startOver"
          >
            Start over
          </button>
        </div>

        <button
          v-if="activeSegment && !upNext && !ended && !playbackError"
          type="button"
          class="skip-segment"
          @click="skipSegment"
        >
          {{ segmentLabel(activeSegment.type) }}
        </button>

        <PlayerUpNext
          v-if="upNext"
          :title="upNext.title"
          :numbering="upNext.numbering"
          :artwork="upNext.artwork"
          :runtime="upNext.runtime"
          :countdown="upNext.countdown"
          :remaining="upNext.remaining"
          :total="UP_NEXT_COUNTDOWN"
          :skip-label="activeSegment ? segmentLabel(activeSegment.type) : ''"
          @skip="skipSegment"
          @play="playNext"
          @cancel="cancelCountdown"
          @dismiss="dismissUpNext"
        />

        <PlayerShortcuts
          v-if="shortcutsOpen"
          @close="shortcutsOpen = false"
        />

        <PlayerEndScreen
          v-if="ended && !watchingPrompt"
          :kind="playing.type"
          :title="title"
          :next="nextInfo"
          @play-next="playNext"
          @more-like-this="leaveFor('related')"
          @details="leaveFor('details')"
          @replay="watchAgain"
          @close="stopPlaying"
        />
      </div>

      <PlayerMini
        v-else
        :title="title"
        :subtitle="subtitle"
        :artwork="artwork"
        :show-art="env.narrow.value"
        :paused="paused"
        :progress="progress"
        @expand="setMode(ScreenFormats.LARGE)"
        @toggle-play="togglePlay"
        @stop="stopPlaying"
      />
      <PlayerStillWatching
        v-if="watchingPrompt && nextInfo"
        :next="nextInfo"
        @continue="continueWatching"
        @stop="stopPlaying"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, markRaw, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useMediaStore } from '@/stores/media'

import PlayerBuffering from './PlayerBuffering.vue'
import PlayerEndScreen from './PlayerEndScreen.vue'
import PlayerError from './PlayerError.vue'
import PlayerGestureLayer from './PlayerGestureLayer.vue'
import PlayerMini from './PlayerMini.vue'
import PlayerOverlay from './PlayerOverlay.vue'
import PlayerSettingsPanel from './PlayerSettingsPanel.vue'
import PlayerSettingsSurface from './PlayerSettingsSurface.vue'
import PlayerShortcuts from './PlayerShortcuts.vue'
import PlayerUpNext from './PlayerUpNext.vue'
import PlayerStillWatching from './PlayerStillWatching.vue'
import { useWatchingActivity } from '@/composables/player/useWatchingActivity'

import PlaybackController, { browserCapabilities } from '@/playback/PlaybackController'
import { ScreenFormats } from '@/enums/ScreenFormats'
import oblectoClient from '@/oblectoClient'
import { imageUrl, subtitleForItem, formatRuntime } from '@/utils/media'
import { describeSeconds, formatSeconds } from '@/utils/time'

import { useControlsVisibility } from '@/composables/player/useControlsVisibility'
import { useFullscreen } from '@/composables/player/useFullscreen'
import { useMediaSessionBridge } from '@/composables/player/useMediaSessionBridge'
import { usePlayerEnvironment } from '@/composables/player/usePlayerEnvironment'
import { usePlayerGestures } from '@/composables/player/usePlayerGestures'
import { usePlayerHotkeys } from '@/composables/player/usePlayerHotkeys'
import { useRemoteBroadcast } from '@/composables/player/useRemoteBroadcast'
import { useVideoElement } from '@/composables/player/useVideoElement'
import { useAuthStore } from '@/stores/auth'
import { streamInLanguage } from '@/playback/languages'

import { IGNORE_RESTORE_PROGRESS_THRESHOLD } from '@/utils/media'
// With autoplay on, the countdown to the next episode starts this many seconds
// before the end (roughly where credits begin) and lasts UP_NEXT_COUNTDOWN
// seconds of playback, so the credits are skipped unless the user cancels.
const UP_NEXT_LEAD = 30
const UP_NEXT_COUNTDOWN = 10

const store = useAppStore()
const mediaStore = useMediaStore()
const router = useRouter()
const authStore = useAuthStore()

const root = ref(null)
const stage = ref(null)
const videoEl = ref(null)
const gestureLayer = ref(null)

const playing = computed(() => store.playing || {})
const autoplay = computed(() => authStore.preferences.autoplayNext)
const host = computed(() => store.host)
const playSizeFormat = computed(() => store.playSizeFormat)

const playingFileId = ref(0)
// Starts from the user's preference; a choice made while watching lasts until
// the preference changes or the page reloads.
const selectedQuality = ref(authStore.preferences.quality)
watch(() => authStore.preferences.quality, quality => { selectedQuality.value = quality })
const selectedAudioStreamIndex = ref(null)
const selectedSubtitleStreamIndex = ref(null)
const subtitleMode = ref('auto')
const speedOptions = [0.5, 0.75, 1, 1.25, 1.5, 2]
const qualityOptions = [
  { value: 'original', label: 'Original' },
  { value: 'auto', label: 'Auto' },
  ...[240, 360, 480, 720, 1080].map(height => ({ value: height, label: `${height}p` }))
]

const playbackSession = ref({})
const playbackError = ref('')
const loading = ref(false)
const paused = ref(true)
const menuPage = ref(null)
const menuAnchor = computed(() => ['audio', 'subtitles'].includes(menuPage.value) ? menuPage.value : 'settings')
const shortcutsOpen = ref(false)
const scrubPreview = ref(null)
const announcement = ref('')
const nextEpisode = ref(null)
const initialProgress = ref(0)
const resumeAfterStreamChange = ref(true)
// Set once the next episode has been asked for, so it is only asked once.
const autoplaying = ref(false)
// The title ran to its end; the end screen offers what to do next.
const ended = ref(false)
const watchingPrompt = ref(false)
// Playback time at which the up-next countdown began; null when not counting.
const countdownStart = ref(null)
const countdownCancelled = ref(false)
const upNextDismissed = ref(false)
// Where playback resumed, shown briefly with a Start over button.
const resumedFrom = ref(null)
let resumedTimer = null
// The browser refused to start playback and wants a gesture on this device.
const autoplayBlocked = ref(false)

let controller = null
let resumeAfterScrub = false

const env = usePlayerEnvironment()
const mediaSession = useMediaSessionBridge()
const fullscreen = useFullscreen(stage)

const hasPlayback = computed(() => Boolean(
  playing.value?.entity && Array.isArray(playing.value.entity.Files) && playing.value.entity.Files.length > 0
))
const watchingActivity = useWatchingActivity({ active: hasPlayback, awaitingConfirmation: watchingPrompt })
const needsConfirmation = () => authStore.preferences.stillWatchingPrompt && watchingActivity.overdue()

const files = computed(() => playing.value?.entity?.Files || [])
const currentFile = computed(() => files.value[playingFileId.value] || null)
const duration = computed(() => playbackSession.value?.duration || currentFile.value?.duration || 0)
const isMini = computed(() => playSizeFormat.value === ScreenFormats.SMALL)
const isFullscreenMode = computed(() => playSizeFormat.value === ScreenFormats.FULLSCREEN)
const modeName = computed(() => {
  if (isMini.value) return 'small'
  return isFullscreenMode.value ? 'fullscreen' : 'large'
})

const video = useVideoElement(videoEl, {
  onEnded,
  onLoadedData: element => {
    env.probeVolumeSupport(element)
    // A new source resets rate and volume on the element, so the user's
    // choices have to be re-applied after every re-attach.
    video.applyState()
  },
  onTimeUpdate: onTimeUpdate,
  onPipEnter: () => {
    env.pipSupported.value = true
    setMode(ScreenFormats.SMALL)
  },
  onPipLeave: () => {
    if (playSizeFormat.value === ScreenFormats.SMALL) setMode(ScreenFormats.LARGE)
  }
})

const chapters = computed(() => playbackSession.value.chapters || [])
const segments = computed(() => playbackSession.value.segments || [])
const trickplay = computed(() => {
  const info = playbackSession.value.trickplay
  return info ? { ...info, sheets: info.sheets.map(url => oblectoClient.sessions.mediaUrl(url)) } : null
})
const activeSegment = computed(() => segments.value.find(segment =>
  video.currentTime.value >= segment.start && video.currentTime.value < segment.end
))
// A credits sequence followed by another scene should not start autoplay early.
const creditsStart = computed(() => {
  const credits = segments.value.filter(segment => segment.type === 'credits')
  return credits.find(segment => segment.end >= duration.value - 4)?.start
    ?? (credits.length ? duration.value : Math.max(0, duration.value - UP_NEXT_LEAD))
})

function segmentLabel (type) {
  return { intro: 'Skip intro', credits: 'Skip credits', recap: 'Skip recap', preview: 'Skip preview' }[type] || 'Skip segment'
}

function skipSegment () {
  if (!activeSegment.value) return
  announcement.value = segmentLabel(activeSegment.value.type)
  video.seekTo(activeSegment.value.end, duration.value)
  visibility.notifyActivity()
}

function seekToChapter (position) {
  video.seekTo(position, duration.value)
  menuPage.value = null
  visibility.notifyActivity()
}

const progress = computed(() => {
  if (!duration.value) return 0
  return Math.min(1, Math.max(0, video.currentTime.value / duration.value))
})

const title = computed(() => playing.value?.title || '')
const subtitle = computed(() => subtitleForItem(playing.value?.type, playing.value?.entity))
const artwork = computed(() => {
  const entity = playing.value?.entity
  if (!entity?.id || !host.value) return ''

  return playing.value.type === 'episode'
    ? imageUrl(host.value, 'episode', entity.id, 'banner')
    : imageUrl(host.value, 'movie', entity.id, 'poster')
})

const nextInfo = computed(() => {
  const next = nextEpisode.value
  if (!next?.id || playing.value?.type !== 'episode') return null

  return {
    title: next.episodeName || 'Next episode',
    artwork: mediaStore.artworkUrl(host.value, 'episode', next.id, 'banner'),
    runtime: formatRuntime(next.runtime) || '',
    numbering: next.airedSeason != null && next.airedEpisodeNumber != null && Number.isInteger(Number(next.airedSeason)) && Number.isInteger(Number(next.airedEpisodeNumber)) ? `S${Number(next.airedSeason)} E${Number(next.airedEpisodeNumber)}` : ''
  }
})

// Counting down (autoplay on), or offered at terminal credits;
// never alongside the end screen.
const upNext = computed(() => {
  if (!nextInfo.value || watchingPrompt.value || ended.value || !duration.value) return null
  if (countdownStart.value !== null) {
    const remaining = Math.ceil(UP_NEXT_COUNTDOWN - (video.currentTime.value - countdownStart.value))
    return { ...nextInfo.value, countdown: true, remaining: Math.min(UP_NEXT_COUNTDOWN, Math.max(0, remaining)) }
  }
  if (!upNextDismissed.value && video.currentTime.value >= creditsStart.value) return { ...nextInfo.value, countdown: false }
  return null
})

function streamsOfType (type) {
  const streams = playbackSession.value?.tracks || currentFile.value?.Streams || []
  return streams
    .filter(stream => stream.codec_type === type && Number.isInteger(stream.index))
    .sort((a, b) => a.index - b.index)
}

const audioStreams = computed(() => streamsOfType('audio'))
const subtitleStreams = computed(() => streamsOfType('subtitle'))
// "On" only when a track is actually showing. The mode alone said on for every
// video, since 'auto' may well pick no track at all.
const subtitlesShowing = computed(() => subtitleMode.value !== 'off' && Number.isInteger(selectedSubtitleStreamIndex.value))

const useSheet = computed(() => env.narrow.value || env.coarsePointer.value)

// The chrome stays up while the user is doing something with it, or while
// there is something to read.
const chromePinned = computed(() => Boolean(
  menuPage.value || shortcutsOpen.value || playbackError.value || scrubPreview.value !== null
))

const visibility = useControlsVisibility({
  active: computed(() => hasPlayback.value && !isMini.value),
  paused,
  pinned: chromePinned
})

const chromeVisible = computed(() => visibility.visible.value)

const gestures = usePlayerGestures(computed(() => gestureLayer.value?.layer || null), {
  enabled: computed(() => hasPlayback.value && !isMini.value),
  volumeSupported: env.volumeSupported,
  getDuration: () => duration.value,
  getPosition: () => video.currentTime.value,
  liveScrub: computed(() => playbackSession.value?.method === 'direct'),
  onActivity: () => visibility.notifyActivity(),
  // A mouse click toggles playback, the way every desktop player does; the
  // chrome is already revealed by pointer movement there. A touch tap toggles
  // the chrome, which is the only way to get it back on a phone.
  onTap: pointerType => {
    if (pointerType === 'mouse') togglePlay()
    else visibility.toggle()
  },
  onDoubleTapSeek: seconds => {
    seekBy(seconds)
    announcement.value = `Seeking ${seconds < 0 ? 'back' : 'forward'} ${describeSeconds(Math.abs(seconds))}`
  },
  onScrubStart: onScrubStart,
  onScrub: (position, live) => {
    scrubPreview.value = position
    if (live) video.seekTo(position, duration.value)
  },
  onScrubEnd: onScrubEnd,
  onVolumeDelta: delta => {
    const next = Math.min(1, Math.max(0, video.volume.value + delta))
    video.setVolume(next)
    return next
  },
  onToggleFullscreen: toggleFullscreen
})

// Keys act on a video whose controls may be hidden (fullscreen, idle), so
// each shows what it did, the way the matching touch gesture does, and says
// it for screen readers.
usePlayerHotkeys({
  togglePlay,
  seekBy: seconds => {
    seekBy(seconds)
    gestures.flashSeek(seconds)
    visibility.notifyActivity()
    announcement.value = `Seeking ${seconds < 0 ? 'back' : 'forward'} ${describeSeconds(Math.abs(seconds))}`
  },
  nudgeVolume: delta => {
    const next = Math.min(1, Math.max(0, video.volume.value + delta))
    video.setVolume(next)
    gestures.showVolumeHud(next)
    announcement.value = `Volume ${Math.round(next * 100)}%`
  },
  toggleMute: () => {
    video.toggleMute()
    gestures.showVolumeHud(video.muted.value ? 0 : video.volume.value)
    announcement.value = video.muted.value ? 'Muted' : 'Unmuted'
  },
  toggleFullscreen,
  toggleSubtitles,
  adjustRate,
  showShortcuts: () => {
    if (isMini.value) return
    menuPage.value = null
    shortcutsOpen.value = !shortcutsOpen.value
  },
  escape: () => {
    if (shortcutsOpen.value) {
      shortcutsOpen.value = false
      return
    }
    if (menuPage.value) {
      menuPage.value = null
      return
    }
    if (isFullscreenMode.value) setMode(ScreenFormats.LARGE)
  }
}, {
  enabled: computed(() => hasPlayback.value && !watchingPrompt.value),
  rootRef: root,
  scoped: isMini
})

// Publishes what this player is doing to the user's other devices, and lets
// them drive it. Everything it needs is already in scope, so it adds no
// playback logic of its own.
const { reportProgress } = useRemoteBroadcast({
  playing,
  paused,
  loading,
  playbackError,
  currentTime: video.currentTime,
  duration,
  volume: video.volume,
  muted: video.muted,
  volumeSupported: env.volumeSupported,
  nextEpisode,
  canSeek: computed(() => duration.value > 0),
  autoplayBlocked,
  controls: {
    play: userControl(resumePlayback),
    pause: userControl(() => video.pause()),
    stop: () => stopPlaying(),
    seek: userControl(position => { if (!watchingPrompt.value) video.seekTo(position, duration.value) }),
    setVolume: userControl(value => video.setVolume(value)),
    setMuted: userControl(value => {
      if (video.muted.value !== value) video.toggleMute()
    }),
    next: () => playNext()
  }
})

function setMode (mode) {
  store.setPlaySizeFormat(mode)
}

function openSettings () {
  menuPage.value = 'source'
}

function toggleMenu (menu) {
  menuPage.value = menuPage.value && menuAnchor.value === menu ? null : menu
}

function togglePlay () {
  if (!hasPlayback.value) return
  if (watchingPrompt.value) return continueWatching()
  if (ended.value) return watchAgain()
  video.togglePlay(paused.value)
}

function seekBy (seconds) {
  video.seekBy(seconds, duration.value)
}

function onScrubStart () {
  visibility.notifyActivity()
  scrubPreview.value = video.currentTime.value

  // Scrubbing an adaptive stream issues a new segment request per seek, so
  // hold playback until the user commits rather than thrashing the backend.
  resumeAfterScrub = !paused.value && playbackSession.value?.method !== 'direct'
  if (resumeAfterScrub) video.pause()
}

function onScrub (position) {
  scrubPreview.value = position
}

function onScrubEnd (position) {
  if (position !== null && position !== undefined) {
    video.seekTo(position, duration.value)
  }

  scrubPreview.value = null

  if (resumeAfterScrub) {
    resumeAfterScrub = false
    void video.play()
  }

  visibility.notifyActivity()
}

function cycleRate () {
  const index = speedOptions.indexOf(video.playbackRate.value)
  video.setRate(speedOptions[(index + 1) % speedOptions.length])
}

function adjustRate (direction) {
  let index = speedOptions.indexOf(video.playbackRate.value)
  if (index === -1) index = speedOptions.indexOf(1)

  const next = Math.min(speedOptions.length - 1, Math.max(0, index + direction))
  video.setRate(speedOptions[next])
}

function toggleFullscreen () {
  if (!env.fullscreenSupported.value) return

  setMode(isFullscreenMode.value ? ScreenFormats.LARGE : ScreenFormats.FULLSCREEN)
}

function viewShow () {
  if (playing.value?.type !== 'episode') return

  router.push({ name: 'SeriesView', params: { seriesId: playing.value.entity.Series.id } })
  setMode(ScreenFormats.SMALL)
}

function getTracking () {
  if (!hasPlayback.value) return []
  return playing.value.entity.TrackMovies || playing.value.entity.TrackEpisodes || []
}

// Share the local position with every mounted card, even while offline.
function updateLocalTracker () {
  if (!hasPlayback.value) return

  const entity = playing.value.entity
  const key = playing.value.type === 'movie' ? 'TrackMovies' : 'TrackEpisodes'

  if (playing.value.type !== 'movie' && playing.value.type !== 'episode') return

  if (!entity[key]) entity[key] = []
  if (!entity[key][0]) entity[key][0] = {}

  entity[key][0].time = video.currentTime.value
  if (duration.value > 0) {
    entity[key][0].progress = Math.min(1, video.currentTime.value / duration.value)
    entity[key][0].updatedAt = new Date().toISOString()
    mediaStore.applyProgress({ type: playing.value.type, id: entity.id, track: entity[key][0] })
  }
}

function onTimeUpdate () {
  if (!hasPlayback.value) return

  updateLocalTracker()
  // Throttled inside the transport, so this is one call per second on the wire.
  reportProgress()

  if (autoplay.value && nextEpisode.value?.id && !countdownCancelled.value && !autoplaying.value && duration.value > 0) {
    const position = video.currentTime.value
    // Seeking back out of the credits calls the countdown off until they
    // come round again.
    if (needsConfirmation() || position < creditsStart.value) countdownStart.value = null
    else if (countdownStart.value === null) countdownStart.value = position
    else if (position - countdownStart.value >= UP_NEXT_COUNTDOWN) playNext({ automatic: true })
  }

  // Seeking back from the end screen puts the title back on.
  if (ended.value && !watchingPrompt.value && duration.value - video.currentTime.value > 1) ended.value = false
}

function onEnded () {
  mediaStore.scheduleRefresh('watch')

  // A title shorter than the countdown, or a countdown that never got to run.
  if (autoplay.value && nextEpisode.value?.id && !countdownCancelled.value) {
    if (needsConfirmation()) {
      showWatchingPrompt()
    } else playNext({ automatic: true })
    return
  }

  ended.value = true
}

// Too short a resume is not worth announcing.
const RESUME_NOTE_MIN_SECONDS = 10
const RESUME_NOTE_MS = 8000

function showResumed (position) {
  clearTimeout(resumedTimer)
  resumedFrom.value = position >= RESUME_NOTE_MIN_SECONDS ? position : null
  if (resumedFrom.value !== null) resumedTimer = setTimeout(() => { resumedFrom.value = null }, RESUME_NOTE_MS)
}

function startOver () {
  clearTimeout(resumedTimer)
  resumedFrom.value = null
  video.seekTo(0, duration.value)
  announcement.value = 'Playing from the beginning'
}

function cancelCountdown () {
  countdownCancelled.value = true
  countdownStart.value = null
}

function dismissUpNext () {
  cancelCountdown()
  upNextDismissed.value = true
}

async function watchAgain () {
  ended.value = false
  countdownCancelled.value = true
  if (!controller?.session) {
    resumeAfterStreamChange.value = true
    if (await updateSession(0)) attachStream()
    return
  }
  video.seekTo(0, duration.value)
  void video.play()
}

// From the end screen: the title is over, so the player closes and the page
// it belongs to opens (for a movie, optionally at "More like this").
function leaveFor (target) {
  const { type, entity } = playing.value
  const destination = type === 'movie'
    ? { name: 'MovieInfo', params: { movieId: entity.id }, ...(target === 'related' ? { hash: '#more-like-this' } : {}) }
    : { name: 'SeriesView', params: { seriesId: entity.Series?.id ?? entity.SeriesId } }

  stopPlaying()
  router.push(destination)
}

async function updateSession (offset = null, requestedAt) {
  const file = files.value[playingFileId.value]
  if (!file || !videoEl.value || !controller) return

  const session = await controller.open(file.id, {
    capabilities: browserCapabilities(videoEl.value),
    position: typeof offset === 'number' ? offset : video.currentTime.value,
    quality: selectedQuality.value,
    forceHls: false,
    audioStreamIndex: Number.isInteger(selectedAudioStreamIndex.value) ? selectedAudioStreamIndex.value : undefined,
    // `null` clears the track server-side while `undefined` leaves it to the
    // server's own choice. The distinction is part of the session contract.
    subtitleStreamIndex: subtitleMode.value === 'off'
      ? null
      : Number.isInteger(selectedSubtitleStreamIndex.value) ? selectedSubtitleStreamIndex.value : undefined,
    subtitleMode: subtitleMode.value
  }, requestedAt)

  return session
}

function attachStream () {
  if (!videoEl.value || !controller) {
    playbackError.value = 'The video player is not ready. Retry playback.'
    loading.value = false
    return
  }

  video.bind()
  controller.attach(videoEl.value, resumeAfterStreamChange.value)
  video.applyState()
}

async function reconfigurePlayback () {
  if (!hasPlayback.value) return

  updateLocalTracker()

  const absoluteTime = video.currentTime.value
  const tracking = getTracking()

  if (tracking[0]) tracking[0].time = absoluteTime

  loading.value = true
  resumeAfterStreamChange.value = !paused.value
  initialProgress.value = absoluteTime

  if (await updateSession(initialProgress.value, performance.now())) attachStream()
}

async function changeFileId (id) {
  resumeAfterStreamChange.value = !paused.value
  updateLocalTracker()

  const tracking = getTracking()

  playingFileId.value = id
  applyTrackPreferences()
  initialProgress.value = tracking[0]?.time || 0

  const session = await updateSession(initialProgress.value)
  menuPage.value = null
  if (session) attachStream()
}

// Tracks for the file about to play, from the user's preferences. The file's
// own stream list is used because the previous session's tracks may still be
// loaded. No match leaves the choice to the server.
function applyTrackPreferences () {
  const preferences = authStore.preferences
  const streams = (currentFile.value?.Streams || []).filter(stream => Number.isInteger(stream.index))
  const ofType = type => streams.filter(stream => stream.codec_type === type)

  subtitleMode.value = preferences.subtitleMode
  selectedAudioStreamIndex.value = streamInLanguage(ofType('audio'), preferences.audioLanguage)
  // An explicit index overrides the server's forced-only selection. When the
  // file listing lacks dispositions, let the server choose from the probe.
  const subtitles = ofType('subtitle').filter(stream =>
    preferences.subtitleMode !== 'forced' || Number(stream.disposition?.forced ?? stream.disposition_forced) === 1
  )
  selectedSubtitleStreamIndex.value = preferences.subtitleMode === 'off'
    ? null
    : streamInLanguage(subtitles, preferences.subtitleLanguage)
}

async function selectQuality (value) {
  selectedQuality.value = ['original', 'auto'].includes(value) ? value : Number(value)
  await reconfigurePlayback()
}

async function selectAudioStream (streamIndex) {
  if (selectedAudioStreamIndex.value === streamIndex) return

  selectedAudioStreamIndex.value = streamIndex
  await reconfigurePlayback()
}

async function setSubtitleMode (mode) {
  if (!['off', 'auto', 'forced'].includes(mode)) return
  if (subtitleMode.value === mode && mode !== 'off') return

  subtitleMode.value = mode
  selectedSubtitleStreamIndex.value = null

  await reconfigurePlayback()
}

async function toggleSubtitles () {
  if (subtitlesShowing.value) return setSubtitleMode('off')

  // Turning captions on shows a track: the user's subtitle language when the
  // file has it, otherwise the first.
  const streams = subtitleStreams.value
  if (!streams.length) return
  const preferred = streamInLanguage(streams, authStore.preferences.subtitleLanguage)

  await selectSubtitleTrack(Number.isInteger(preferred) ? preferred : streams[0].index)
}

async function selectSubtitleTrack (streamIndex) {
  if (subtitleMode.value === 'off') subtitleMode.value = 'auto'
  if (streamIndex === selectedSubtitleStreamIndex.value) return

  selectedSubtitleStreamIndex.value = streamIndex
  await reconfigurePlayback()
}

function retry () {
  void controller?.retry(videoEl.value).then(session => {
    if (session) video.applyState()
  })
}

function showWatchingPrompt () {
  watchingPrompt.value = true
  ended.value = true
  countdownStart.value = null
  menuPage.value = null
  shortcutsOpen.value = false
  video.pause()
  if (isMini.value) setMode(ScreenFormats.LARGE)
  if (document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {})
}

function continueWatching () {
  watchingActivity.reset()
  watchingPrompt.value = false
  playNext()
}

// User commands reset activity even when they arrive through another device
// or the browser's media controls, rather than DOM input.
function userControl (action) {
  return (...args) => {
    watchingActivity.notify()
    return action(...args)
  }
}

function resumePlayback () {
  if (watchingPrompt.value) return continueWatching()
  if (ended.value) return watchAgain()
  return video.play()
}

function playNext ({ automatic = false } = {}) {
  if (!nextEpisode.value?.id || autoplaying.value) return
  if (automatic && needsConfirmation()) return
  if (!automatic) {
    watchingActivity.reset()
    watchingPrompt.value = false
  }
  autoplaying.value = true
  countdownStart.value = null
  // Explicitly local: `playEpisode` would route to whatever remote target this
  // device has selected, so a device playing under remote control would fling
  // its own next episode at a third device. Continuous: it takes over this
  // player as it is, fullscreen or docked.
  store.playEpisodeLocal(nextEpisode.value.id, { continuous: true })
}

function stopPlaying () {
  void controller?.stop()

  watchingPrompt.value = false
  watchingActivity.reset()
  store.clearPlaying()
  mediaStore.scheduleRefresh('watch')

  menuPage.value = null
  paused.value = true
  loading.value = false
  autoplaying.value = false
  playbackError.value = ''
  playbackSession.value = {}
  selectedAudioStreamIndex.value = null
  selectedSubtitleStreamIndex.value = null
  subtitleMode.value = 'auto'

  setMode(ScreenFormats.SMALL)
}

function createController () {
  if (controller) return

  controller = markRaw(new PlaybackController(oblectoClient.sessions, state => {
    if (state.session) {
      playbackSession.value = state.session
      initialProgress.value = 0
      selectedAudioStreamIndex.value = state.session.selectedTracks.audioStreamIndex
      selectedSubtitleStreamIndex.value = state.session.selectedTracks.subtitleStreamIndex
    }
    if (state.error !== undefined) playbackError.value = state.error
    if (state.loading !== undefined) loading.value = state.loading
    // The controller is the single writer of `paused`; transport actions call
    // the element directly, so there is no watcher to feed back into it.
    if (state.paused !== undefined) paused.value = state.paused
    if (state.blocked !== undefined) autoplayBlocked.value = state.blocked
  }))
}

watch(paused, isPaused => {
  mediaSession.setPlaybackState(isPaused ? 'paused' : 'playing')
})

watch(playSizeFormat, async mode => {
  switch (mode) {
    case ScreenFormats.FULLSCREEN:
      await fullscreen.enter()
      break

    case ScreenFormats.LARGE:
      await fullscreen.exit()
      if (env.pipSupported.value && document.pictureInPictureElement) {
        await document.exitPictureInPicture().catch(() => {})
      }
      break

    // The in-page mini player; the browser's own window is a separate choice
    // (enterPip), and entering it lands here through onPipEnter.
    case ScreenFormats.SMALL:
      await fullscreen.exit()
      break
  }
})

// Large or fullscreen, the player covers the page and behaves as a dialog: the
// page behind is inert (App.vue), focus moves into the player, and comes back
// to where it was (the Play button, usually) when the player is docked or
// closed.
const immersive = computed(() => hasPlayback.value && !isMini.value)
let returnFocus = null
watch(immersive, async (now, before) => {
  if (now && !before) {
    returnFocus = document.activeElement
    await nextTick()
    const focusTarget = watchingPrompt.value ? root.value?.querySelector('.still-watching button') : root.value
    focusTarget?.focus({ preventScroll: true })
  } else if (!now && before) {
    const target = returnFocus
    returnFocus = null
    await nextTick()
    if (target?.isConnected && !root.value?.contains(target)) target.focus({ preventScroll: true })
  }
})

// Called straight from the click, which the browser requires: by the time a
// mode watcher runs, the user activation may already have lapsed.
function enterPip () {
  if (!env.pipSupported.value || !videoEl.value || document.pictureInPictureElement) return
  videoEl.value.requestPictureInPicture().catch(() => {})
}

// The browser's own fullscreen exit (Esc, the system button) must push the
// store back, or the UI keeps claiming it is fullscreen.
watch(fullscreen.isFullscreen, active => {
  if (!active && playSizeFormat.value === ScreenFormats.FULLSCREEN) {
    setMode(ScreenFormats.LARGE)
  }
})

watch(() => authStore.me?.id, () => {
  watchingActivity.reset()
  if (watchingPrompt.value) stopPlaying()
})

watch(() => authStore.preferences.stillWatchingPrompt, enabled => {
  if (!enabled && watchingPrompt.value) {
    watchingPrompt.value = false
    nextTick(() => root.value?.querySelector('.end-screen button')?.focus())
  }
})

watch(playing, async newState => {
  watchingPrompt.value = false
  if (!newState?.continuous || !newState?.entity) watchingActivity.reset()
  // A new title opens large; one that continues from the last (the next
  // episode) keeps whatever size the player already has.
  if (newState?.entity && !newState.continuous) setMode(ScreenFormats.LARGE)

  initialProgress.value = 0
  // A particular version asked for by id ("Play this version"), else the first.
  playingFileId.value = Math.max(0, (newState?.entity?.Files || []).findIndex(file => file.id === newState?.fileId))
  menuPage.value = null
  shortcutsOpen.value = false
  paused.value = true
  loading.value = false
  autoplaying.value = false
  ended.value = false
  resumedFrom.value = null
  countdownStart.value = null
  countdownCancelled.value = false
  upNextDismissed.value = false
  playbackError.value = ''
  scrubPreview.value = null
  applyTrackPreferences()
  nextEpisode.value = null

  if (!newState?.entity) {
    // Logout and source changes can clear the store independently of the
    // Close button, including while a session request is still in flight.
    if (controller?.request) void controller.stop()
    mediaSession.setPlaybackState('none')
    return
  }

  loading.value = true
  createController()

  await nextTick()
  video.bind()

  const tracking = getTracking()
  const shouldPreSeek = tracking[0] ? tracking[0].progress < IGNORE_RESTORE_PROGRESS_THRESHOLD : false

  if (Number.isFinite(newState.startAt)) initialProgress.value = newState.startAt
  else if (tracking[0] !== undefined && shouldPreSeek) initialProgress.value = tracking[0].time

  // Picking up where the user left off is said out loud, with the way back
  // to the beginning next to it.
  showResumed(Number.isFinite(newState.startAt) ? 0 : initialProgress.value)

  resumeAfterStreamChange.value = true

  if (await updateSession(initialProgress.value, newState.requestedAt)) attachStream()
  if (playing.value !== newState) return

  mediaSession.setMetadata({
    title: newState.title,
    album: newState.type === 'episode' ? newState.entity.Series?.seriesName : '',
    artwork: artwork.value
  })

  mediaSession.setHandlers({
    play: userControl(resumePlayback),
    pause: userControl(() => video.pause()),
    stop: stopPlaying,
    nexttrack: playNext,
    seekbackward: userControl(() => { if (!watchingPrompt.value) seekBy(-10) }),
    seekforward: userControl(() => { if (!watchingPrompt.value) seekBy(10) }),
    seekto: userControl(details => {
      if (!watchingPrompt.value && typeof details?.seekTime === 'number') video.seekTo(details.seekTime, duration.value)
    })
  })

  if (newState.type === 'episode') {
    try {
      const next = await oblectoClient.episodeLibrary.getNext(newState.entity.id)
      if (playing.value === newState) nextEpisode.value = next
    } catch {
      // Missing next-episode metadata must not interrupt the current video.
    }
  }
}, { immediate: true })

// Pages reserve space for the docked mini-player only while it is on screen.
watch([hasPlayback, isMini, env.narrow], ([active, mini, narrow]) => {
  const reserve = active && mini && !document.pictureInPictureElement
    ? (narrow ? '84px' : '0px')
    : '0px'

  document.documentElement.style.setProperty('--mini-player-reserve', reserve)
}, { immediate: true })

onBeforeUnmount(() => {
  clearTimeout(resumedTimer)
  mediaSession.clear()
  document.documentElement.style.setProperty('--mini-player-reserve', '0px')
  void controller?.destroy()
})
</script>

<style scoped lang="sass">
.player-root
  position: fixed
  color: var(--color-text)
  // Focus lands here when the player opens; the controls inside show their own.
  &:focus
    outline: none

.player-surfaces
  display: contents

.stage
  position: relative
  width: 100%
  height: 100%
  background: #000
  overflow: hidden

video
  display: block
  width: 100%
  height: 100%
  object-fit: contain
  // Every pointer interaction belongs to the gesture layer above it.
  pointer-events: none

.player-root[data-mode='large'],
.player-root[data-mode='fullscreen']
  inset: 0
  z-index: var(--z-player)
  height: 100vh
  height: 100dvh

// Each mode has its own entrance, so switching mode replays it. The large one
// is opacity only: a transform here would briefly re-anchor the fixed-position
// settings sheet inside it.
.player-root[data-mode='large'] .stage,
.player-root[data-mode='fullscreen'] .stage
  animation: motion-fade var(--motion-base) var(--ease-out)

.player-root[data-mode='small'] .stage
  animation: motion-rise var(--motion-slow) var(--ease-out)

// A brief note that playback picked up where the user left off.
.resumed
  position: absolute
  left: 24px
  bottom: 112px
  display: flex
  align-items: center
  gap: 12px
  padding: 8px 8px 8px 16px
  border: 1px solid var(--color-border)
  border-radius: 999px
  background: rgba(20, 20, 20, 0.88)
  font-size: 0.9rem
  animation: motion-rise var(--motion-base) var(--ease-out)
  button
    min-height: var(--control-size)
    padding: 6px 14px
    border: 0
    border-radius: 999px
    background: rgba(255, 255, 255, 0.14)
    color: var(--color-text)
    font-weight: 700
    cursor: pointer
    &:hover
      background: rgba(255, 255, 255, 0.24)
    &:focus-visible
      outline: 2px solid var(--color-text)
      outline-offset: 2px

@media (max-width: 600px)
  .resumed
    left: 12px
    bottom: 96px

.player-root[data-mode='small']
  z-index: var(--z-player-mini)
  right: calc(20px + var(--safe-right))
  bottom: calc(20px + var(--safe-bottom))
  width: clamp(260px, 24vw, 340px)

  .stage
    display: grid
    grid-template-rows: auto 64px
    height: auto
    border: 1px solid var(--color-border)
    border-radius: var(--radius-md)
    box-shadow: var(--shadow-strong)
    background: var(--color-surface-card)

  video
    aspect-ratio: 16 / 9
    height: auto

// Phone: a docked bar rather than a floating card, so it cannot sit on top of
// whatever the page is showing. The video is docked into the thumbnail slot
// rather than hidden - `display: none` lets some browsers suspend decoding.
@media (max-width: 760px)
  .player-root[data-mode='small']
    left: calc(8px + var(--safe-left))
    right: calc(8px + var(--safe-right))
    bottom: calc(8px + var(--safe-bottom))
    width: auto

    .stage
      grid-template-rows: 64px
      height: 64px

    video
      position: absolute
      top: 50%
      left: 10px
      z-index: 1
      width: 52px
      height: 34px
      border-radius: var(--radius-sm)
      object-fit: cover
      transform: translateY(-50%)
</style>

<style scoped lang="sass">
.skip-segment
  position: absolute
  right: calc(20px + var(--safe-right))
  bottom: calc(150px + var(--safe-bottom))
  z-index: 3
  min-height: 44px
  padding: 10px 18px
  border: 1px solid var(--color-border-strong)
  border-radius: var(--radius-sm)
  background: var(--color-surface-card)
  color: var(--color-text)
  font-weight: 700
  cursor: pointer
  &:focus-visible
    outline: 2px solid var(--color-accent)
    outline-offset: 3px
</style>
