<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  active: boolean
  videoUrl: string
  videoSourceStatus?: 'idle' | 'loading' | 'ready' | 'missing' | 'error'
}>()
const emit = defineEmits<{ ended: []; exit: []; skip: [] }>()

type SourceStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'
type VideoState = 'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'error' | 'ended'
type VideoShape = 'unknown' | 'portrait' | 'landscape' | 'square'

const videoRef = ref<HTMLVideoElement | null>(null)
const surfaceRef = ref<HTMLButtonElement | null>(null)
const videoState = ref<VideoState>('idle')
const elapsed = ref(0)
const duration = ref(0)
const muted = ref(false)
const videoShape = ref<VideoShape>('unknown')
let videoTimeout: number | undefined

const sourceStatus = computed<SourceStatus>(() => {
  const status = props.videoSourceStatus
  if (!status) return props.videoUrl.trim() ? 'ready' : 'missing'
  if (status === 'ready' && !props.videoUrl.trim()) return 'missing'
  return status
})
const isSourceReady = computed(() => sourceStatus.value === 'ready' && props.videoUrl.trim().length > 0)
const isSourceLoading = computed(() => sourceStatus.value === 'idle' || sourceStatus.value === 'loading')
const isSourceMissing = computed(() => sourceStatus.value === 'missing')
const isSourceError = computed(() => sourceStatus.value === 'error')
const isError = computed(() => videoState.value === 'error')
const isPreparingVideo = computed(
  () => props.active && (isSourceLoading.value || (isSourceReady.value && videoState.value === 'loading')),
)
const showChrome = computed(
  () => isSourceReady.value && !isError.value && (videoState.value === 'paused' || videoState.value === 'blocked'),
)
const canTogglePlayback = computed(
  () => isSourceReady.value && (videoState.value === 'playing' || videoState.value === 'paused' || videoState.value === 'blocked'),
)
const stageState = computed(() => {
  if (isSourceMissing.value) return 'missing'
  if (isSourceError.value) return 'source-error'
  if (isError.value) return 'error'
  if (isPreparingVideo.value) return 'loading'
  return videoState.value
})
const surfaceLabel = computed(() => {
  if (videoState.value === 'playing') return '暂停生日短片'
  if (videoState.value === 'blocked') return '轻点播放生日短片'
  return '继续播放生日短片'
})
const resumeLabel = computed(() => videoState.value === 'blocked' ? '轻点播放' : '已暂停 · 轻点继续播放')
const progress = computed(() => {
  if (!duration.value || !Number.isFinite(duration.value)) return 0
  return Math.min(1, Math.max(0, elapsed.value / duration.value))
})
const timeLabel = computed(() => formatTime(elapsed.value) + ' / ' + formatTime(duration.value))

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const minutes = Math.floor(total / 60)
  return minutes + ':' + String(total % 60).padStart(2, '0')
}
function clearVideoTimeout(): void {
  if (videoTimeout !== undefined) { window.clearTimeout(videoTimeout); videoTimeout = undefined }
}
function handlePlayFailure(error: unknown): void {
  if (videoState.value === 'ended' || videoState.value === 'idle') return
  const name = typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : ''
  clearVideoTimeout()
  if (name === 'NotAllowedError') videoState.value = 'blocked'
  else if (name !== 'AbortError') videoState.value = 'error'
}
function armVideoTimeout(): void {
  clearVideoTimeout()
  videoTimeout = window.setTimeout(() => {
    if (videoState.value === 'loading') videoState.value = 'error'
  }, 8000)
}
function startPlayback(): void {
  const video = videoRef.value
  if (!video || !isSourceReady.value || isError.value) return
  if (videoState.value === 'ended') {
    elapsed.value = 0
    try { video.currentTime = 0 } catch { /* 若重置被拒绝，仍交给 play() 与媒体事件处理 */ }
  }
  videoState.value = 'loading'
  armVideoTimeout()
  try {
    const played = video.play()
    if (played && typeof played.catch === 'function') void played.catch(handlePlayFailure)
  } catch (error) {
    handlePlayFailure(error)
  }
}
function pausePlayback(): void {
  clearVideoTimeout()
  const video = videoRef.value
  if (video && !video.paused) {
    try { video.pause() } catch { /* 由媒体事件或卸载兜底 */ }
  }
  if (videoState.value === 'playing' || videoState.value === 'loading') videoState.value = 'paused'
}
function focusSurface(): void {
  surfaceRef.value?.focus()
}
function retryPlayback(): void {
  const video = videoRef.value
  if (!video || !isSourceReady.value) return
  try { video.load() } catch { /* 交给 error 事件或超时兜底 */ }
  videoState.value = 'loading'
  startPlayback()
}
function handleSurfaceTap(): void {
  if (videoState.value === 'playing') {
    videoRef.value?.pause()
  } else if (videoState.value === 'paused' || videoState.value === 'blocked') {
    startPlayback()
  }
}
function toggleMute(): void {
  muted.value = !muted.value
  if (videoRef.value) videoRef.value.muted = muted.value
}
function syncVideoShape(): void {
  const video = videoRef.value
  if (!video || !video.videoWidth || !video.videoHeight) return
  if (video.videoHeight > video.videoWidth) videoShape.value = 'portrait'
  else if (video.videoWidth > video.videoHeight) videoShape.value = 'landscape'
  else videoShape.value = 'square'
}
function onPlaying(): void {
  clearVideoTimeout()
  videoState.value = 'playing'
}
function onPause(): void {
  if (videoState.value === 'playing') videoState.value = 'paused'
}
function onVideoError(): void {
  clearVideoTimeout()
  videoState.value = 'error'
}
function onTimeUpdate(): void {
  const video = videoRef.value
  if (!video) return
  elapsed.value = video.currentTime || 0
  if (Number.isFinite(video.duration) && video.duration > 0) duration.value = video.duration
}
function onLoadedMetadata(): void {
  const video = videoRef.value
  if (video && Number.isFinite(video.duration)) duration.value = video.duration
  syncVideoShape()
}
function onEnded(): void {
  clearVideoTimeout()
  videoState.value = 'ended'
  elapsed.value = duration.value
  emit('ended')
}
function handleVisibilityChange(): void {
  if (document.visibilityState === 'hidden' && videoState.value === 'playing') videoRef.value?.pause()
}

watch([isSourceReady, () => props.active], ([ready, active]) => {
  if (active && ready && videoState.value === 'idle') startPlayback()
})
watch(() => props.active, (active) => { if (!active) pausePlayback() })
onMounted(() => document.addEventListener('visibilitychange', handleVisibilityChange))
onBeforeUnmount(() => {
  clearVideoTimeout()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  if (videoRef.value && !videoRef.value.paused) videoRef.value.pause()
})

defineExpose({ startPlayback, pausePlayback, focusSurface })
</script>

<template>
  <section
    class="cl-bday-film"
    :class="{ 'is-active': active, 'is-paused': showChrome, 'is-ended': videoState === 'ended', 'is-portrait-video': videoShape === 'portrait', 'is-landscape-video': videoShape === 'landscape' }"
    :aria-hidden="!active"
    :inert="!active"
    :data-state="stageState"
  >
    <span class="cl-bday-film-aura" aria-hidden="true"></span>
    <div class="cl-bday-film-frame">
      <video
        ref="videoRef"
        class="cl-bday-video"
        :src="videoUrl || undefined"
        playsinline
        webkit-playsinline
        preload="metadata"
        :muted="muted"
        tabindex="-1"
        disablepictureinpicture
        aria-label="给老婆的生日小电影"
        @playing="onPlaying"
        @pause="onPause"
        @ended="onEnded"
        @error="onVideoError"
        @timeupdate="onTimeUpdate"
        @loadedmetadata="onLoadedMetadata"
      />
    </div>

    <button
      v-if="isSourceReady && !isError && videoState !== 'ended'"
      ref="surfaceRef"
      type="button"
      class="cl-bday-player-surface"
      :class="{ 'is-revealed': showChrome }"
      :aria-label="surfaceLabel"
      :aria-disabled="!canTogglePlayback"
      @click="handleSurfaceTap"
    >
      <span v-if="showChrome" class="cl-bday-player-resume" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M8.5 5.5v13l10-6.5z" /></svg>
      </span>
      <span v-if="showChrome" class="cl-bday-player-hint" aria-hidden="true">{{ resumeLabel }}</span>
    </button>

    <div v-if="isPreparingVideo" class="cl-bday-film-layer" role="status">
      <span class="cl-bday-loader" aria-hidden="true"></span>
      <p>小电影准备中…</p>
    </div>

    <div v-else-if="isSourceMissing" class="cl-bday-film-layer cl-bday-film-fallback" role="status">
      <p class="cl-bday-film-fallback-title">小电影还在准备中</p>
      <p class="cl-bday-film-fallback-copy">先看看写给你的话吧。</p>
      <div class="cl-bday-film-fallback-actions">
        <button class="cl-bday-ghost-btn" type="button" data-bday-action="go-card" @click="emit('skip')">先看写给你的话</button>
        <button class="cl-bday-text-btn" type="button" data-bday-action="exit-video" @click="emit('exit')">退出</button>
      </div>
    </div>

    <div v-else-if="isSourceError" class="cl-bday-film-layer cl-bday-film-fallback" role="alert">
      <p class="cl-bday-film-fallback-title">没能打开这段小电影</p>
      <p class="cl-bday-film-fallback-copy">写给你的话都还在。</p>
      <div class="cl-bday-film-fallback-actions">
        <button class="cl-bday-ghost-btn" type="button" data-bday-action="go-card" @click="emit('skip')">先看写给你的话</button>
        <button class="cl-bday-text-btn" type="button" data-bday-action="exit-video" @click="emit('exit')">退出</button>
      </div>
    </div>

    <div v-else-if="isError" class="cl-bday-film-layer cl-bday-film-fallback" role="alert">
      <p class="cl-bday-film-fallback-title">视频这一次没加载出来</p>
      <p class="cl-bday-film-fallback-copy">没关系，写给你的话都还在。</p>
      <div class="cl-bday-film-fallback-actions">
        <button class="cl-bday-ghost-btn" type="button" data-bday-action="retry-video" @click="retryPlayback">再试一次</button>
        <button class="cl-bday-text-btn" type="button" data-bday-action="go-card" @click="emit('skip')">先看写给你的话</button>
        <button class="cl-bday-text-btn" type="button" data-bday-action="exit-video" @click="emit('exit')">退出</button>
      </div>
    </div>

    <template v-if="showChrome">
      <header class="cl-bday-player-top">
        <span class="cl-bday-player-title">给老婆的生日小电影</span>
        <button class="cl-bday-player-exit" type="button" data-bday-action="exit-video" @click="emit('exit')">退出</button>
      </header>
      <footer class="cl-bday-player-bottom">
        <div
          class="cl-bday-player-progress"
          role="progressbar"
          aria-label="视频进度"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="Math.round(progress * 100)"
        >
          <span class="cl-bday-player-progress-fill" :style="{ transform: 'scaleX(' + progress + ')' }"></span>
        </div>
        <span class="cl-bday-player-time">{{ timeLabel }}</span>
        <button
          class="cl-bday-player-mute"
          type="button"
          data-bday-action="mute-video"
          :aria-label="muted ? '取消静音' : '静音'"
          :aria-pressed="muted"
          @click="toggleMute"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
            <path v-if="!muted" d="M15 9a4.5 4.5 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11" />
            <path v-else d="m15.5 9.5 4 5m0-5-4 5" />
          </svg>
        </button>
      </footer>
    </template>

    <div v-if="videoState === 'playing' && isSourceReady && !isError" class="cl-bday-player-rail" aria-hidden="true">
      <span class="cl-bday-player-rail-fill" :style="{ transform: 'scaleX(' + progress + ')' }"></span>
    </div>
  </section>
</template>

<style>
/* 独立沉浸式放映：只在生日体验内部使用；自定义控件在暂停或播放被拦截时显现。 */
.cl-bday-film,
.cl-bday-film *,
.cl-bday-film *::before,
.cl-bday-film *::after { box-sizing: border-box; }

.cl-bday-film {
  position: absolute;
  inset: 0;
  z-index: 2;
  overflow: hidden;
  background: var(--cl-bday-night);
  color: var(--cl-bday-on-dark);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  isolation: isolate;
  transition: opacity var(--cl-dur-sheet) var(--cl-bday-ease), visibility 0s linear var(--cl-dur-sheet);
}
.cl-bday-film.is-active {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity var(--cl-dur-sheet) var(--cl-bday-ease), visibility 0s linear 0s;
}
.cl-bday-film.is-active.is-ended {
  opacity: 0;
  pointer-events: none;
  transition: opacity 760ms var(--cl-bday-ease), visibility 0s linear 0s;
}
.cl-bday-film button { appearance: none; -webkit-appearance: none; font: inherit; }
.cl-bday-film p { margin: 0; }

.cl-bday-film-aura {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: radial-gradient(ellipse at 50% 42%, var(--cl-bday-light), transparent 64%);
  opacity: .26;
  pointer-events: none;
}
.cl-bday-film.is-landscape-video .cl-bday-film-aura {
  background:
    radial-gradient(ellipse 78% 34% at 50% 50%, var(--cl-bday-light), transparent 72%),
    radial-gradient(ellipse 60% 38% at 50% 0%, var(--cl-bday-gold-soft), transparent 64%),
    radial-gradient(ellipse 60% 38% at 50% 100%, var(--cl-bday-gold-soft), transparent 64%);
  opacity: .44;
}
.cl-bday-film-frame {
  position: absolute;
  z-index: 1;
  top: var(--cl-safe-top);
  right: var(--cl-safe-right);
  bottom: var(--cl-safe-bottom);
  left: var(--cl-safe-left);
  overflow: hidden;
}
.cl-bday-video {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: transparent;
}

.cl-bday-player-surface {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--cl-space-4);
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--cl-bday-on-dark);
  text-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.cl-bday-player-surface[aria-disabled='true'] { cursor: default; }
.cl-bday-player-surface.is-revealed {
  background: linear-gradient(to bottom, var(--cl-bday-film-veil) 0%, transparent 32%, transparent 62%, var(--cl-bday-film-veil) 100%);
}
.cl-bday-player-surface:focus-visible { outline: 2px solid var(--cl-bday-gold); outline-offset: -4px; }
.cl-bday-player-resume {
  display: grid;
  place-items: center;
  width: 82px;
  height: 82px;
  border: 1px solid var(--cl-bday-gold-soft);
  border-radius: 50%;
  background: var(--cl-bday-film-scrim);
  color: var(--cl-bday-gold);
  box-shadow: 0 18px 46px -18px var(--cl-bday-shadow);
}
.cl-bday-player-resume svg { margin-left: 4px; }
.cl-bday-player-hint {
  padding: 5px var(--cl-space-4) 5px calc(var(--cl-space-4) + .1em);
  border: 1px solid var(--cl-bday-gold-soft);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-film-scrim);
  color: var(--cl-bday-on-dark);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  letter-spacing: .1em;
  text-shadow: 0 2px 12px var(--cl-bday-shadow);
}

.cl-bday-player-top {
  position: absolute;
  z-index: 4;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-3);
  padding: calc(var(--cl-safe-top) + 8px) max(var(--cl-space-4), var(--cl-safe-right)) 28px max(var(--cl-space-4), var(--cl-safe-left));
  background: linear-gradient(to bottom, var(--cl-bday-film-scrim) 0%, var(--cl-bday-film-scrim) 70%, transparent 100%);
  pointer-events: none;
}
.cl-bday-player-top > * { pointer-events: auto; }
.cl-bday-player-title {
  font-family: var(--cl-bday-font-serif);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  letter-spacing: .08em;
  color: var(--cl-bday-on-dark);
}
.cl-bday-player-exit {
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-4);
  border: 1px solid var(--cl-bday-gold-soft);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-film-scrim);
  color: var(--cl-bday-on-dark);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  letter-spacing: .08em;
  cursor: pointer;
}
.cl-bday-player-exit:focus-visible { outline: 2px solid var(--cl-bday-gold); outline-offset: 3px; }

.cl-bday-player-bottom {
  position: absolute;
  z-index: 4;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: var(--cl-space-2);
  padding: 44px max(var(--cl-space-4), var(--cl-safe-right)) calc(var(--cl-safe-bottom) + 10px) max(var(--cl-space-4), var(--cl-safe-left));
  background: linear-gradient(to top, var(--cl-bday-film-scrim) 0%, var(--cl-bday-film-scrim) 70%, transparent 100%);
  color: var(--cl-bday-on-dark);
}
.cl-bday-player-progress {
  position: relative;
  flex: 1 1 auto;
  height: 18px;
  overflow: hidden;
  display: flex;
  align-items: center;
}
.cl-bday-player-progress::before {
  content: '';
  flex: 1 1 auto;
  height: 2px;
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-film-chip);
}
.cl-bday-player-progress-fill {
  position: absolute;
  left: 0;
  top: 8px;
  width: 100%;
  height: 2px;
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-gold);
  transform-origin: left center;
}
.cl-bday-player-time {
  flex: none;
  min-width: 68px;
  color: var(--cl-bday-on-dark-2);
  font-size: var(--cl-fs-caption-2);
  line-height: var(--cl-lh-caption-2);
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.cl-bday-player-mute {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--cl-hit-min);
  height: var(--cl-hit-min);
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--cl-bday-on-dark);
  cursor: pointer;
}
.cl-bday-player-mute:focus-visible { outline: 2px solid var(--cl-bday-gold); outline-offset: 2px; }

.cl-bday-player-rail {
  position: absolute;
  z-index: 3;
  left: max(var(--cl-space-5), var(--cl-safe-left));
  right: max(var(--cl-space-5), var(--cl-safe-right));
  bottom: calc(var(--cl-safe-bottom) + 14px);
  height: 2px;
  overflow: hidden;
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-film-chip);
  pointer-events: none;
}
.cl-bday-player-rail-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: var(--cl-bday-gold);
  transform-origin: left center;
}

.cl-bday-film-layer {
  position: absolute;
  z-index: 5;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--cl-space-3);
  padding: calc(var(--cl-safe-top) + 56px) var(--cl-space-5) calc(var(--cl-safe-bottom) + 88px);
  text-align: center;
  background: var(--cl-bday-film-veil);
  color: var(--cl-bday-on-dark);
  font-size: var(--cl-fs-subhead);
  line-height: 1.6;
}
.cl-bday-loader {
  width: 24px;
  height: 24px;
  border: 1px solid var(--cl-bday-on-dark-2);
  border-top-color: var(--cl-bday-gold);
  border-radius: 50%;
}
.cl-bday-film-fallback-title {
  font-family: var(--cl-bday-font-serif);
  font-size: var(--cl-fs-title-2);
  line-height: var(--cl-lh-title-2);
}
.cl-bday-film-fallback-copy {
  color: var(--cl-bday-on-dark-2);
  font-size: var(--cl-fs-subhead);
}
.cl-bday-film-fallback-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--cl-space-3);
  margin-top: var(--cl-space-2);
}
.cl-bday-ghost-btn {
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-5);
  border: 1px solid var(--cl-bday-on-dark-2);
  border-radius: var(--cl-radius-pill);
  background: transparent;
  color: var(--cl-bday-on-dark);
  font-size: var(--cl-fs-subhead);
  cursor: pointer;
}
.cl-bday-text-btn {
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-2);
  border: 0;
  background: transparent;
  color: var(--cl-bday-gold);
  font-size: var(--cl-fs-subhead);
  text-decoration: underline;
  text-underline-offset: 4px;
  cursor: pointer;
}
.cl-bday-ghost-btn:focus-visible,
.cl-bday-text-btn:focus-visible { outline: 2px solid var(--cl-bday-gold); outline-offset: 3px; }

@media (prefers-reduced-motion: no-preference) {
  .cl-bday-film.is-active .cl-bday-video { animation: cl-bday-cinema-reveal 900ms var(--cl-bday-ease) both; }
  .cl-bday-film.is-active .cl-bday-film-aura { animation: cl-bday-cinema-aura 8s ease-in-out infinite alternate; }
  .cl-bday-film.is-active.is-landscape-video .cl-bday-film-aura { animation: cl-bday-cinema-aura-wide 8s ease-in-out infinite alternate; }
  .cl-bday-loader { animation: cl-bday-cinema-spin 900ms linear infinite; }
  .cl-bday-player-top, .cl-bday-player-bottom { animation: cl-bday-cinema-fade 260ms ease both; }
  .cl-bday-player-surface.is-revealed .cl-bday-player-resume { animation: cl-bday-cinema-resume 280ms var(--cl-bday-ease) both; }
  .cl-bday-player-surface.is-revealed .cl-bday-player-hint { animation: cl-bday-cinema-fade 320ms ease both; }
}
@keyframes cl-bday-cinema-reveal {
  from { opacity: .25; transform: scale(1.015); }
  to { opacity: 1; transform: none; }
}
@keyframes cl-bday-cinema-aura {
  from { opacity: .18; transform: scale(.97); }
  to { opacity: .34; transform: scale(1.05); }
}
@keyframes cl-bday-cinema-aura-wide {
  from { opacity: .34; transform: scale(.97); }
  to { opacity: .58; transform: scale(1.05); }
}
@keyframes cl-bday-cinema-spin { to { transform: rotate(360deg); } }
@keyframes cl-bday-cinema-fade { from { opacity: .55; } to { opacity: 1; } }
@keyframes cl-bday-cinema-resume {
  from { opacity: .35; transform: scale(.9); }
  to { opacity: 1; transform: none; }
}
</style>
