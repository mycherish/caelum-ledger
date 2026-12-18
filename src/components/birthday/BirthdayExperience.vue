<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { BIRTHDAY_DATE } from '../../domain/birthday'
import BirthdayFilmPlayer from './BirthdayFilmPlayer.vue'

const props = withDefaults(defineProps<{
  videoUrl?: string
  /** 由 App 的本地视频加载 composable 提供；未传时按有无 videoUrl 推断。 */
  videoSourceStatus?: 'idle' | 'loading' | 'ready' | 'missing' | 'error'
  photoUrl?: string
  /** 生日次日起从账本常驻入口回看：仅更新卡内提示，不改当天入口或影片内容。 */
  archived?: boolean
}>(), { videoUrl: '', photoUrl: '', archived: false })

const emit = defineEmits<{ close: [] }>()

type Scene = 'cover' | 'film' | 'card'
type SourceStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'

const dialogRef = ref<HTMLDialogElement | null>(null)
const filmPlayerRef = ref<InstanceType<typeof BirthdayFilmPlayer> | null>(null)
const cardScrollRef = ref<HTMLElement | null>(null)
const cardTitleRef = ref<HTMLElement | null>(null)
const cardPhotoRef = ref<HTMLButtonElement | null>(null)

const scene = ref<Scene>('cover')
const photoFailed = ref(false)
const closing = ref(false)
/* 显示日期跟随 BIRTHDAY_DATE，调整日期时只需改一个常量。 */
const birthdayLabel = BIRTHDAY_DATE.replace(/-/g, ' · ')
/* 与 BirthdayFilmPlayer 结束态 opacity 760ms 过渡一致，淡完才切入纪念卡。 */
const FILM_END_FADE_MS = 760

let endedTimeout: number | undefined
let closeTimeout: number | undefined
let previousFocus: HTMLElement | null = null
let savedCardScrollTop = 0
let replayingFromCard = false

const sourceStatus = computed<SourceStatus>(() => {
  const status = props.videoSourceStatus
  if (!status) return props.videoUrl.trim() ? 'ready' : 'missing'
  if (status === 'ready' && !props.videoUrl.trim()) return 'missing'
  return status
})
const rewatchHint = computed(() => props.archived
  ? '以后想再看，可以从账本页的「生日贺卡」打开。'
  : '今天之内，想再看可以从账本页的「今天的礼物」打开。')
const hasPhoto = computed(() => props.photoUrl.trim().length > 0 && !photoFailed.value)
const dialogLabel = computed(() => {
  if (scene.value === 'film') return '给老婆的生日小电影'
  if (scene.value === 'card') return '写给你的生日纪念卡'
  return '生日快乐，老婆'
})
const announcement = computed(() => {
  if (scene.value === 'film') return '生日小电影'
  if (scene.value === 'card') return '生日纪念卡'
  return ''
})

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
function clearEndedTimeout(): void {
  if (endedTimeout !== undefined) { window.clearTimeout(endedTimeout); endedTimeout = undefined }
}
function clearCloseTimeout(): void {
  if (closeTimeout !== undefined) { window.clearTimeout(closeTimeout); closeTimeout = undefined }
}
function onFilmEnded(): void {
  if (scene.value !== 'film') return
  clearEndedTimeout()
  if (prefersReducedMotion()) goToCard()
  else endedTimeout = window.setTimeout(goToCard, FILM_END_FADE_MS)
}
function goToCard(): void {
  clearEndedTimeout()
  filmPlayerRef.value?.pausePlayback()
  const fromCard = replayingFromCard
  replayingFromCard = false
  scene.value = 'card'
  void nextTick(() => {
    const scroller = cardScrollRef.value
    if (scroller) scroller.scrollTop = fromCard ? savedCardScrollTop : 0
    if (fromCard) cardPhotoRef.value?.focus({ preventScroll: true })
    else cardTitleRef.value?.focus({ preventScroll: true })
  })
}
function openFilm(): void {
  if (closing.value) return
  scene.value = 'film'
  /* 就绪时留在这次点击的调用栈里调用 play()，iOS Safari 才会认定为用户手势。 */
  filmPlayerRef.value?.startPlayback()
  void nextTick(() => filmPlayerRef.value?.focusSurface())
}
function openFilmFromCard(): void {
  if (closing.value) return
  savedCardScrollTop = cardScrollRef.value?.scrollTop ?? 0
  replayingFromCard = true
  openFilm()
}
function onPhotoError(): void {
  photoFailed.value = true
}
function requestClose(): void {
  if (closing.value) return
  closing.value = true
  clearEndedTimeout()
  filmPlayerRef.value?.pausePlayback()
  if (prefersReducedMotion()) {
    emit('close')
    return
  }
  clearCloseTimeout()
  closeTimeout = window.setTimeout(() => emit('close'), 220)
}
function onCancel(event: Event): void {
  event.preventDefault()
  requestClose()
}

onMounted(() => {
  const active = document.activeElement
  previousFocus = active instanceof HTMLElement && active !== document.body ? active : null
  const dialog = dialogRef.value
  if (dialog) {
    if (typeof dialog.showModal === 'function') {
      try { dialog.showModal() } catch { dialog.setAttribute('open', '') }
    } else dialog.setAttribute('open', '')
    dialog.focus()
  }
  document.documentElement.classList.add('cl-birthday-open')
})
onBeforeUnmount(() => {
  clearEndedTimeout()
  clearCloseTimeout()
  document.documentElement.classList.remove('cl-birthday-open')
  if (dialogRef.value?.open) dialogRef.value.close()
  if (previousFocus?.isConnected) previousFocus.focus()
})
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialogRef"
      class="cl-bday"
      :class="{ 'cl-bday--closing': closing }"
      :aria-label="dialogLabel"
      aria-modal="true"
      tabindex="-1"
      @cancel="onCancel"
    >
      <div class="cl-bday-world">
        <span class="cl-visually-hidden" role="status">{{ announcement }}</span>

        <!-- 01 封面 -->
        <section
          class="cl-bday-scene cl-bday-cover"
          :class="{ 'is-active': scene === 'cover' }"
          :aria-hidden="scene !== 'cover'"
          :inert="scene !== 'cover'"
        >
          <span class="cl-bday-cover-light" aria-hidden="true"></span>

          <header class="cl-bday-topbar">
            <span class="cl-bday-date">{{ birthdayLabel }}</span>
            <button class="cl-bday-quiet" type="button" @click="requestClose">先不拆</button>
          </header>

          <div class="cl-bday-cover-main">
            <h1 id="cl-bday-cover-title" class="cl-bday-cover-title">
              <span>生日快乐，</span>
              <span>老婆。</span>
            </h1>
            <p class="cl-bday-cover-sub">今天的第一笔账，先别急着记。</p>
          </div>

          <footer class="cl-bday-cover-foot">
            <button class="cl-bday-primary" type="button" data-bday-action="open-gift" @click="openFilm">
              <span>拆开礼物</span>
              <span class="cl-bday-primary-arrow" aria-hidden="true">→</span>
            </button>
          </footer>
        </section>


        <!-- 02 小电影：独立全屏放映，不在生日体验里出现任何管理操作 -->
        <BirthdayFilmPlayer
          ref="filmPlayerRef"
          :active="scene === 'film'"
          :video-url="videoUrl"
          :video-source-status="sourceStatus"
          @ended="onFilmEnded"
          @exit="requestClose"
          @skip="goToCard"
        />

        <!-- 03 纪念卡 -->
        <section
          class="cl-bday-scene cl-bday-card"
          :class="{ 'is-active': scene === 'card' }"
          :aria-hidden="scene !== 'card'"
          :inert="scene !== 'card'"
        >
          <header class="cl-bday-cardbar">
            <span class="cl-bday-date">{{ birthdayLabel }}</span>
            <button class="cl-bday-round cl-bday-round--ink" type="button" aria-label="关闭生日纪念卡" @click="requestClose">×</button>
          </header>

          <div ref="cardScrollRef" class="cl-bday-card-scroll">
            <figure class="cl-bday-photo">
              <button
                ref="cardPhotoRef"
                type="button"
                class="cl-bday-photo-trigger"
                data-bday-action="replay-film"
                @click="openFilmFromCard"
              >
                <span class="cl-bday-photo-push">
                  <span class="cl-bday-photo-frame">
                    <img
                      v-if="hasPhoto"
                      class="cl-bday-photo-img"
                      :src="photoUrl"
                      alt="我们仨的合照"
                      decoding="async"
                      @error="onPhotoError"
                    />
                    <span v-else class="cl-bday-photo-fallback" role="img" aria-label="一家三口的合照">
                      <span aria-hidden="true">家</span>
                    </span>
                  </span>
                </span>
                <span class="cl-bday-photo-hint">轻触相框，重温我们的故事</span>
              </button>
              <figcaption>我们仨 · 2026</figcaption>
            </figure>

            <div class="cl-bday-letter">
              <p class="cl-bday-letter-lead">今天这一笔，我替你记：</p>
              <h2 ref="cardTitleRef" class="cl-bday-letter-core" tabindex="-1">
                欠你一个生日快乐，<br />利息是一辈子。
              </h2>
              <div class="cl-bday-letter-body">
                <p>谢谢你一直陪着我。</p>
                <p>我们有了女儿，也有了自己的小家。日子大多是琐碎的，回头看，平常的日子才最珍贵。</p>
                <p>以后还想和你一起经历更多事情。每一年的生日，我都想给你留点值得记住的东西。</p>
              </div>
              <p class="cl-bday-letter-sign">生日快乐，老婆。<span>—— 老公</span></p>
            </div>
          </div>

          <footer class="cl-bday-card-foot">
            <button class="cl-bday-primary cl-bday-primary--wide" type="button" data-bday-action="accept-gift" @click="requestClose">收下这份礼物</button>
            <p class="cl-bday-card-hint">{{ rewatchHint }}</p>
          </footer>
        </section>
      </div>
    </dialog>
  </Teleport>
</template>

<style>
/* 生日彩蛋：独立的暖色「今天这一页」。所有 class 以 cl-bday 开头，避免影响账本样式。 */
.cl-bday,
.cl-bday *,
.cl-bday *::before,
.cl-bday *::after { box-sizing: border-box; }

.cl-bday {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: var(--cl-bday-paper);
  color: var(--cl-bday-ink);
  overflow: hidden;
  font-family: var(--cl-font-sans);
  font-size: var(--cl-fs-body);
  line-height: 1.5;
  text-align: left;
  -webkit-font-smoothing: antialiased;
  -webkit-text-size-adjust: 100%;
  color-scheme: light;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.cl-bday[open] { display: block; animation: cl-bday-dialog-in var(--cl-dur-state) linear both; }
.cl-bday::backdrop { background: var(--cl-bday-night); }
.cl-bday:focus { outline: none; }
.cl-bday[open].cl-bday--closing { animation: cl-bday-dialog-out 220ms ease both; pointer-events: none; }
.cl-bday button { appearance: none; -webkit-appearance: none; font: inherit; }

.cl-bday-world { position: relative; width: 100%; height: 100%; overflow: hidden; isolation: isolate; }

.cl-bday-scene {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity var(--cl-dur-sheet) var(--cl-bday-ease), visibility 0s linear var(--cl-dur-sheet);
}
.cl-bday-scene.is-active {
  z-index: 1;
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity var(--cl-dur-sheet) var(--cl-bday-ease), visibility 0s linear 0s;
}

/* ---------- 01 封面 ---------- */
.cl-bday-cover {
  overflow: hidden;
  padding: calc(var(--cl-safe-top) + 12px) max(var(--cl-page-gutter), var(--cl-safe-right)) calc(var(--cl-safe-bottom) + 28px) max(var(--cl-page-gutter), var(--cl-safe-left));
  text-align: center;
  background-color: var(--cl-bday-paper);
  background-image: repeating-linear-gradient(115deg, var(--cl-bday-grain) 0 1px, transparent 1px 6px);
}
.cl-bday-cover-light {
  position: absolute;
  z-index: 0;
  top: 43%;
  left: 50%;
  width: min(120vw, 620px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(circle, var(--cl-bday-light) 0%, transparent 68%);
  transform: translate(-50%, -50%);
  opacity: .9;
  pointer-events: none;
}
.cl-bday-topbar,
.cl-bday-cover-main,
.cl-bday-cover-foot { position: relative; z-index: 1; }

.cl-bday-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-2);
  min-height: var(--cl-hit-min);
}
.cl-bday-date {
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  letter-spacing: .12em;
  white-space: nowrap;
}
.cl-bday-quiet {
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-1);
  border: 0;
  background: transparent;
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  cursor: pointer;
}
.cl-bday-quiet:focus-visible { outline: 2px solid var(--cl-bday-clay); outline-offset: 2px; border-radius: var(--cl-radius-xs); }

.cl-bday-cover-main {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-block: var(--cl-space-6);
}
.cl-bday-cover-main::before {
  content: '';
  width: 28px;
  height: 1px;
  margin-bottom: var(--cl-space-6);
  background: var(--cl-bday-gold);
  opacity: .9;
  transform-origin: center;
}
.cl-bday-cover-title {
  margin: 0;
  padding: 0;
  font-family: var(--cl-bday-font-serif);
  font-size: clamp(42px, 13vw, 60px);
  line-height: 1.16;
  font-weight: 600;
  letter-spacing: .01em;
  color: var(--cl-bday-ink);
  text-wrap: balance;
}
.cl-bday-cover-title span { display: block; }
.cl-bday-cover-sub {
  max-width: 22em;
  margin: var(--cl-space-6) 0 0;
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-body);
  line-height: 1.65;
  letter-spacing: .02em;
  text-wrap: balance;
}
.cl-bday-cover-foot { display: flex; justify-content: center; }

.cl-bday-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--cl-space-2);
  min-height: 56px;
  padding: 0 var(--cl-space-7);
  border: 1px solid var(--cl-bday-pine);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-pine);
  color: var(--cl-bday-paper);
  box-shadow: 0 20px 40px -24px var(--cl-bday-shadow);
  font-family: var(--cl-font-sans);
  font-size: var(--cl-fs-headline);
  line-height: 1.3;
  font-weight: var(--cl-weight-semibold);
  letter-spacing: .04em;
  cursor: pointer;
  transition: transform var(--cl-dur-press) var(--cl-ease-press);
}
.cl-bday-cover-foot .cl-bday-primary { min-width: 220px; }
.cl-bday-primary:active { transform: scale(var(--cl-press-scale)); }
.cl-bday-primary:focus-visible { outline: 2px solid var(--cl-bday-clay); outline-offset: 4px; }
.cl-bday-primary--wide { display: flex; width: 100%; padding-inline: var(--cl-space-4); }
.cl-bday-primary-arrow { font-size: 1.05em; line-height: 1; }


/* ---------- 关闭按钮（纪念卡沿用） ---------- */
.cl-bday-round {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--cl-hit-min);
  height: var(--cl-hit-min);
  border: 0;
  border-radius: 50%;
  background: var(--cl-bday-film-chip);
  color: var(--cl-bday-on-dark);
  font-size: 25px;
  line-height: 1;
  cursor: pointer;
}
.cl-bday-round--ink { background: transparent; color: var(--cl-bday-ink-2); }
.cl-bday-round:focus-visible { outline: 2px solid var(--cl-bday-gold); outline-offset: 2px; }
/* ---------- 03 纪念卡 ---------- */
/* ---------- 03 纪念卡 ---------- */
.cl-bday-card { background: var(--cl-bday-paper); color: var(--cl-bday-ink); }
.cl-bday-cardbar,
.cl-bday-card-foot { flex: none; width: 100%; max-width: 520px; margin-inline: auto; }
.cl-bday-cardbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-2);
  min-height: var(--cl-hit-min);
  padding: calc(var(--cl-safe-top) + 8px) max(var(--cl-space-5), var(--cl-safe-right)) 4px max(var(--cl-space-5), var(--cl-safe-left));
}
.cl-bday-card-scroll {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  max-width: 520px;
  margin-inline: auto;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  padding: var(--cl-space-2) max(var(--cl-space-5), var(--cl-safe-right)) var(--cl-space-7) max(var(--cl-space-5), var(--cl-safe-left));
}
.cl-bday-card-scroll::-webkit-scrollbar { display: none; }

.cl-bday-photo { width: 100%; max-width: 360px; margin: 0 auto; padding-top: var(--cl-space-3); }
.cl-bday-photo-trigger {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: var(--cl-radius-xs);
  background: transparent;
  color: inherit;
  text-align: center;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.cl-bday-photo-trigger:focus-visible { outline: 2px solid var(--cl-bday-clay); outline-offset: 4px; }
.cl-bday-photo-push { display: block; }
.cl-bday-photo-frame {
  display: block;
  position: relative;
  padding: 10px 10px 16px;
  border-radius: var(--cl-radius-xs);
  background: var(--cl-bday-photo-edge);
  box-shadow: 0 2px 3px var(--cl-bday-shadow-soft), 0 26px 42px -24px var(--cl-bday-shadow);
  transform: rotate(-1.1deg);
}
.cl-bday-photo-frame::before {
  content: '';
  position: absolute;
  top: -11px;
  left: 50%;
  width: 64px;
  height: 20px;
  border-left: 1px dashed var(--cl-bday-gold-soft);
  border-right: 1px dashed var(--cl-bday-gold-soft);
  background: var(--cl-bday-tape);
  transform: translateX(-50%) rotate(-2deg);
  opacity: .8;
}
.cl-bday-photo-img {
  display: block;
  width: 100%;
  height: auto;
  max-height: 58vh;
  object-fit: contain;
  border-radius: 2px;
  background: var(--cl-bday-paper-deep);
}
.cl-bday-photo-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 2px;
  background: var(--cl-bday-paper-deep);
  color: var(--cl-bday-clay);
}
.cl-bday-photo-fallback span { font-family: var(--cl-bday-font-serif); font-size: clamp(72px, 24vw, 110px); opacity: .55; }
.cl-bday-photo-hint {
  display: block;
  margin-top: var(--cl-space-4);
  color: var(--cl-bday-clay);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  letter-spacing: .04em;
  text-align: center;
}
.cl-bday-photo figcaption {
  margin-top: var(--cl-space-4);
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  letter-spacing: .1em;
  text-align: center;
}

.cl-bday-letter { margin-top: var(--cl-space-6); }
.cl-bday-letter p { margin: 0; }
.cl-bday-letter p.cl-bday-letter-lead {
  margin-bottom: var(--cl-space-2);
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  letter-spacing: .05em;
}
.cl-bday-letter-core {
  margin: 0;
  outline: none;
  font-family: var(--cl-bday-font-serif);
  font-size: clamp(28px, 8vw, 38px);
  line-height: 1.45;
  font-weight: 600;
  letter-spacing: .01em;
  color: var(--cl-bday-ink);
  text-wrap: balance;
}
.cl-bday-letter-body {
  display: grid;
  gap: var(--cl-space-4);
  margin-top: var(--cl-space-5);
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-body);
  line-height: 1.85;
}
.cl-bday-letter p.cl-bday-letter-sign {
  margin-top: var(--cl-space-5);
  color: var(--cl-bday-ink);
  font-family: var(--cl-bday-font-serif);
  font-size: var(--cl-fs-headline);
  line-height: 1.8;
  text-align: right;
}
.cl-bday-letter-sign span { display: block; color: var(--cl-bday-ink-2); font-size: var(--cl-fs-subhead); letter-spacing: .08em; }

.cl-bday-card-foot { padding: var(--cl-space-2) max(var(--cl-space-5), var(--cl-safe-right)) calc(var(--cl-safe-bottom) + 14px) max(var(--cl-space-5), var(--cl-safe-left)); }
.cl-bday-card-hint {
  margin: var(--cl-space-2) 0 0;
  color: var(--cl-bday-ink-2);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  text-align: center;
}

/* ---------- 动效：只在未要求减少动态时启用 ---------- */
@media (prefers-reduced-motion: no-preference) {
  .cl-bday-cover.is-active .cl-bday-topbar { animation: cl-bday-fade 500ms ease both; }
  .cl-bday-cover.is-active .cl-bday-cover-light { animation: cl-bday-breathe 7s ease-in-out infinite alternate; }
  .cl-bday-cover.is-active .cl-bday-cover-main::before { animation: cl-bday-grow 500ms var(--cl-bday-ease) both; }
  .cl-bday-cover.is-active .cl-bday-cover-title span { animation: cl-bday-rise 700ms var(--cl-bday-ease) both; }
  .cl-bday-cover.is-active .cl-bday-cover-title span:nth-child(2) { animation-delay: 80ms; }
  .cl-bday-cover.is-active .cl-bday-cover-sub { animation: cl-bday-rise 700ms var(--cl-bday-ease) 220ms both; }
  .cl-bday-cover.is-active .cl-bday-cover-foot .cl-bday-primary { animation: cl-bday-rise 700ms var(--cl-bday-ease) 420ms both; }

  .cl-bday-card.is-active .cl-bday-cardbar { animation: cl-bday-fade 400ms ease both; }
  .cl-bday-card.is-active .cl-bday-photo-frame { animation: cl-bday-photo-settle 900ms var(--cl-bday-ease) both; }
  .cl-bday-card.is-active .cl-bday-photo-push { animation: cl-bday-photo-push 14s ease-out 900ms both; }
  .cl-bday-card.is-active .cl-bday-letter-lead { animation: cl-bday-rise 600ms var(--cl-bday-ease) 170ms both; }
  .cl-bday-card.is-active .cl-bday-letter-core { animation: cl-bday-rise 700ms var(--cl-bday-ease) 260ms both; }
  .cl-bday-card.is-active .cl-bday-letter-body { animation: cl-bday-rise 700ms var(--cl-bday-ease) 380ms both; }
  .cl-bday-card.is-active .cl-bday-letter-sign { animation: cl-bday-rise 600ms var(--cl-bday-ease) 520ms both; }
  .cl-bday-card.is-active .cl-bday-card-foot { animation: cl-bday-rise 500ms var(--cl-bday-ease) 620ms both; }
}

@keyframes cl-bday-dialog-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes cl-bday-dialog-out { to { opacity: 0; } }
@keyframes cl-bday-fade { from { opacity: 0.5; } to { opacity: 1; } }
@keyframes cl-bday-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes cl-bday-grow { from { opacity: 0; transform: scaleX(.2); } to { opacity: .9; transform: scaleX(1); } }
@keyframes cl-bday-breathe { from { opacity: .65; transform: translate(-50%, -50%) scale(.96); } to { opacity: 1; transform: translate(-50%, -50%) scale(1.04); } }
@keyframes cl-bday-photo-settle {
  from { opacity: 0; transform: translateY(26px) rotate(-3deg) scale(.98); }
  to { opacity: 1; transform: rotate(-1.1deg); }
}
@keyframes cl-bday-photo-push {
  from { transform: scale(1); }
  to { transform: scale(1.025); }
}
</style>
