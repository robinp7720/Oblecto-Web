import PlaybackTelemetry from './PlaybackTelemetry.js'
import Hls from 'hls.js'

export function browserCapabilities(video) {
  const supports = type => !!video.canPlayType(type)
  // Keep headroom for variable bitrate peaks. Missing estimates stay adaptive.
  const connection = window.navigator.connection
  const downlink = connection?.downlink
  const directPlayBitrate = !connection?.saveData && Number.isFinite(downlink)
    ? Math.floor(downlink * 600000) : 0
  const hevc = supports('video/mp4; codecs="hvc1.2.4.L153.B0"')
  return {
    ...(directPlayBitrate > 0 ? { directPlayBitrate } : {}),
    containers: supports('video/mp4; codecs="avc1.4d401f"') ? ['mp4', 'm4v'] : [],
    videoCodecs: [...(supports('video/mp4; codecs="avc1.4d401f"') ? ['h264'] : []), ...(hevc ? ['hevc'] : [])],
    audioCodecs: supports('audio/mp4; codecs="mp4a.40.2"') ? ['aac'] : [],
    profiles: ['Baseline', 'Constrained Baseline', 'Main', 'High', ...(hevc ? ['Main 10'] : [])],
    maxLevel: hevc ? 153 : 51, maxBitDepth: hevc ? 10 : 8, maxAudioChannels: 2, maxHeight: 2160,
    hdr: hevc && !!window.matchMedia?.('(dynamic-range: high)').matches, nativeTracks: false,
    hls: Hls.isSupported() || supports('application/vnd.apple.mpegurl')
  }
}

/** Owns media loading, recovery, and server-session lifetime; UI only renders its state. */
export default class PlaybackController {
  constructor(client, changed = () => {}) {
    this.client = client
    this.changed = changed
    this.generation = 0
    this.serial = Promise.resolve()
    this.listeners = []
    this.networkRetries = 0
    this.mediaRecovered = false
    this.fellBack = false
    this.progressSerial = Promise.resolve()
    this.closing = Promise.resolve()
  }
  emit(values) { this.changed(values) }
  async update(session, options, signal) {
    try {
      return await this.client.update(session.sessionId, { ...options, revision: session.revision }, signal)
    } catch (error) {
      // The server may have committed the revision even though its reply was
      // lost. Check once before treating the operation as failed.
      if (signal.aborted || !['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK'].includes(error.code)) throw error
      const current = await this.client.get(session.sessionId, signal)
      if (current.sessionId !== session.sessionId || current.revision !== session.revision + 1) throw error
      return current
    }
  }
  open(fileId, options, requestedAt = performance.now(), restart = false) {
    // A failed create has no session. Retry must still target this file and position.
    this.request = { fileId, options }
    this.preparation?.abort()
    this.preparation = new AbortController()
    const { signal } = this.preparation
    clearTimeout(this.endTimer)
    this.endTimer = null
    const generation = ++this.generation
    this.serial = this.serial.catch(() => {}).then(async () => {
      if (generation !== this.generation) return null
      this.emit({ loading: true, error: '', blocked: false })
      let next
      const previous = this.session
      try {
        if (!restart && previous && this.fileId === fileId) {
          await this.report()
          if (signal.aborted || this.session !== previous) return null
          next = await this.update(previous, options, signal)
        } else {
          await this.releaseSession()
          if (signal.aborted) return null
          next = await this.client.create(fileId, options, signal)
        }
        if (generation !== this.generation) {
          if (this.session === previous && previous) await this.releaseSession()
          else if (next.sessionId !== previous?.sessionId) await this.client.stop(next.sessionId).catch(() => {})
          return null
        }
        if (this.session?.sessionId !== next.sessionId) {
          this.telemetry = new PlaybackTelemetry()
          this.requestedAt = requestedAt
          this.firstPlaybackMs = null
        }
        this.session = next
        this.fileId = fileId
        this.emit({ session: next, loading: true })
        return next
      } catch (error) {
        // A superseded PATCH may still have changed the server revision.
        // Start fresh rather than issuing another PATCH against stale media.
        if (signal.aborted) {
          if (previous && previous === this.session) await this.releaseSession()
        } else this.fail(error.response?.data?.message || error.message || 'Playback could not start.')
        return null
      } finally {
        if (this.preparation?.signal === signal) this.preparation = null
      }
    })
    return this.serial
  }
  attach(video, autoplay = true) {
    if (!this.session || !video) return
    this.detach()
    this.video = video
    this.heartbeat = setInterval(() => this.report(), 10000)
    this.autoplay = autoplay
    this.networkRetries = 0
    this.mediaRecovered = false
    const generation = this.generation
    const autoCopy = this.autoCopy()
    const canFallback = this.session.method === 'direct' || autoCopy
    if (canFallback) this.fellBack = false
    let slowSegments = 0
    let lastTime = -1
    let lastAdvance = Date.now()
    this.watchdog = setInterval(() => {
      if (generation !== this.generation) return
      if (video.currentTime !== lastTime || video.ended || (video.paused && !this.autoplay)) {
        lastTime = video.currentTime
        lastAdvance = Date.now()
      } else if (Date.now() - lastAdvance > (canFallback ? 12000 : 60000)) {
        clearInterval(this.watchdog)
        if (canFallback) this.fallback()
        else this.fail('Playback stopped making progress. Retry to resume.')
      }
    }, 1000)
    const on = (name, handler) => {
      video.addEventListener(name, handler)
      this.listeners.push(() => video.removeEventListener(name, handler))
    }
    let playing = false
    let lastLevel = 0
    let loadSeconds = 0
    const updateQualityCap = () => {
      if (!this.hls || generation !== this.generation) return
      // Account for generation (time to first byte) as well as transfer. Allow
      // downshifts even when there is too little buffer for an upward switch.
      const ahead = this.telemetry.bufferedSeconds(video) / video.playbackRate
      this.hls.autoLevelCapping = playing && ahead >= Math.max(3, 1.5 * loadSeconds) ? -1 : lastLevel
    }
    on('loadedmetadata', () => {
      if (generation !== this.generation) return
      video.currentTime = Math.min(this.session.position || 0, Number.isFinite(video.duration) ? video.duration : this.session.duration)
      // `blocked` distinguishes "the browser refused to start" from "the user
      // paused it". Locally they look the same; from another device driving
      // this one they do not, and a refusal there needs saying out loud.
      if (autoplay) video.play().catch(error => {
        if (generation !== this.generation || !this.session) return
        if (error.name === 'NotAllowedError') {
          this.autoplay = false
          this.emit({ paused: true, loading: false, blocked: true })
        } else if (error.name !== 'AbortError') void this.fallback()
      })
      else video.pause()
    })
    const resume = () => {
      clearTimeout(this.endTimer)
      this.endTimer = null
    }
    on('waiting', () => { this.telemetry.sample(video); this.telemetry.buffering = true; this.emit({ loading: true }); this.report() })
    on('playing', () => {
      resume()
      if (this.firstPlaybackMs === null) this.firstPlaybackMs = Math.round(performance.now() - this.requestedAt)
      this.telemetry.sample(video); this.telemetry.hasPlayed = true; this.telemetry.seeking = false; this.telemetry.buffering = false
      playing = true
      updateQualityCap()
      this.report(); this.autoplay = true; this.emit({ loading: false, paused: false, error: '', blocked: false }) })
    on('pause', () => { this.autoplay = false; this.emit({ paused: true }); if (!video.ended) this.report() })
    on('timeupdate', () => this.telemetry.sample(video))
    on('seeking', () => {
      if (video.currentTime < video.duration) resume()
      this.telemetry.seeking = true
      updateQualityCap()
      this.report()
    })
    on('ratechange', () => this.report())
    on('seeked', () => this.report())
    on('ended', () => {
      if (this.endTimer || generation !== this.generation) return
      void this.report()
      // Allow an immediate replay or a seek back, without keeping an ended
      // session alive indefinitely through heartbeats on an open tab.
      this.endTimer = setTimeout(() => this.releaseSession(), 30000)
    })
    on('error', () => { if (generation === this.generation) this.fallback() })
    const url = this.client.mediaUrl(this.session.mediaUrl)
    if (this.session.method !== 'direct' && Hls.isSupported()) {
      const policy = { default: { maxTimeToFirstByteMs: 60000, maxLoadTimeMs: 60000, timeoutRetry: { maxNumRetry: 0, retryDelayMs: 0, maxRetryDelayMs: 0 }, errorRetry: { maxNumRetry: 0, retryDelayMs: 0, maxRetryDelayMs: 0 } } }
      this.hls = new Hls({ enableWorker: true, lowLatencyMode: false, startLevel: 0, testBandwidth: false, abrMaxWithRealBitrate: true, maxBufferLength: 30, maxMaxBufferLength: 60, backBufferLength: 30, manifestLoadPolicy: policy, playlistLoadPolicy: policy, fragLoadPolicy: policy, startPosition: this.session.position || 0 })
      this.hls.on(Hls.Events.FRAG_BUFFERED, (_event, { frag, stats }) => {
        if (generation !== this.generation || frag.type !== 'main' || stats.aborted || typeof frag.sn !== 'number') return
        lastLevel = frag.level
        loadSeconds = (stats.loading.end - stats.loading.start) / 1000
        // A copy-only playlist has no lower level for hls.js to select.
        // Fall back before the remaining buffer drains on a sustained slowdown.
        if (autoCopy && playing && !video.paused && !video.seeking) {
          slowSegments = loadSeconds * video.playbackRate > frag.duration ? slowSegments + 1 : 0
          if (slowSegments >= 2 && this.telemetry.bufferedSeconds(video) < 2 * frag.duration) {
            void this.fallback()
            return
          }
        }
        updateQualityCap()
      })
      this.hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || generation !== this.generation) return
        if (autoCopy) { void this.fallback(); return }
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && this.networkRetries < 3) {
          const delay = 1000 * 2 ** this.networkRetries++
          clearTimeout(this.retryTimer)
          this.retryTimer = setTimeout(() => {
            if (generation !== this.generation || !this.hls) return
            if (!this.hls.levels.length) this.hls.loadSource(url)
            else this.hls.startLoad(video.currentTime)
          }, delay)
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !this.mediaRecovered) {
          this.mediaRecovered = true
          this.hls.recoverMediaError()
        } else this.fail('Playback was interrupted. Check your connection and retry.')
      })
      // loadSource resets the cap, including during network retries.
      this.hls.on(Hls.Events.MANIFEST_PARSED, () => {
        updateQualityCap()
        if (this.hls && this.session.subtitleUrl) this.hls.subtitleTrack = 0
      })
      this.hls.loadSource(url)
      this.hls.attachMedia(video)
    } else {
      video.src = url
      if (this.session.method === 'direct' && this.session.subtitleUrl) {
        this.track = document.createElement('track')
        this.track.kind = 'subtitles'
        this.track.label = 'Subtitles'
        this.track.default = true
        this.track.src = this.client.mediaUrl(this.session.subtitleUrl)
        video.appendChild(this.track)
      }
      video.load()
    }
  }
  autoCopy() {
    return this.session?.method === 'remux' && this.request?.options.quality === 'auto' && !this.request.options.forceHls
  }
  async fallback() {
    if (!this.request || !this.session || (this.session.method !== 'direct' && !this.autoCopy()) || this.fellBack) {
      this.fail('This media could not be played. Retry playback or select another source.')
      return
    }
    this.fellBack = true
    this.hls?.stopLoad()
    const video = this.video
    const autoplay = !video.paused || this.autoplay
    const next = await this.open(this.fileId, { ...this.request.options, position: video.currentTime || this.session.position, forceHls: true, quality: 'auto' })
    if (next) this.attach(video, autoplay)
  }
  async retry(video = this.video) {
    if (!this.request || !video) return
    this.fellBack = false
    const { fileId, options } = this.request
    const position = this.session && this.fileId === fileId
      ? video.currentTime || this.session.position || 0
      : options.position
    const session = await this.open(fileId, { ...options, position }, performance.now(), true)
    if (session) this.attach(video, true)
    return session
  }
  report(failed = false) {
    if (!this.session || this.endTimer) return this.progressSerial
    const ready = this.video && this.video.readyState > 0
    if (!ready && !failed) return this.progressSerial
    const session = this.session
    const body = { revision: session.revision }
    if (failed) body.failed = true
    if (ready) {
      body.position = this.video.currentTime
      body.paused = this.video.paused
      Object.assign(body, this.telemetry.report(this.video))
      if (this.firstPlaybackMs != null) body.firstPlaybackMs = this.firstPlaybackMs
    }
    this.progressSerial = this.progressSerial.catch(() => {}).then(() => this.client.progress(session.sessionId, body)).catch(error => {
      if (error.response?.status === 404 && this.session === session) this.fail('Playback session expired. Retry to resume.')
    })
    return this.progressSerial
  }
  fail(error) {
    if (this.session && this.request && this.fileId === this.request.fileId && this.video?.readyState > 0) {
      this.request.options = { ...this.request.options, position: this.video.currentTime }
    }
    void this.releaseSession(true)
    this.emit({ error, loading: false, paused: true })
  }
  detach() {
    clearInterval(this.heartbeat)
    clearTimeout(this.endTimer)
    this.endTimer = null
    clearInterval(this.watchdog)
    clearTimeout(this.retryTimer)
    this.listeners.splice(0).forEach(remove => remove())
    this.hls?.destroy()
    this.hls = null
    this.track?.remove()
    this.track = null
    if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load() }
  }
  releaseSession(failed = false) {
    const session = this.session
    if (!session) return this.closing
    // Sample before the UI can unmount or reset the media element. A second
    // stop (e.g. unmount during close) shares this final report and DELETE.
    const saved = this.report(failed)
    this.session = null
    this.detach()
    this.closing = saved.then(() => this.client.stop(session.sessionId)).catch(() => {})
    return this.closing
  }
  async stop() {
    this.request = null
    ++this.generation
    this.preparation?.abort()
    this.fellBack = false
    await Promise.all([this.serial, this.releaseSession()])
  }
  destroy() { return this.stop() }
}
