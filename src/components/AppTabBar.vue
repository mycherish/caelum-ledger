<script setup lang="ts">
import { rememberGesture } from '../composables/useGestureGuide'
import { useShortcut, reached, slide, useDrag } from '../composables/useLedgerGestures'
import { RouterLink, useRouter } from 'vue-router'

const props = withDefaults(
  defineProps<{
    /** 导入预览中不打开记账面板（05 §3.5） */
    progress?: number
    lift?: boolean
    compact?: boolean
    showFab?: boolean
  }>(),
  { showFab: true },
)

const emit = defineEmits<{
  /** 「记一笔」被点击（壳负责跳转 / 打开 Sheet） */
  add: []
}>()
const router = useRouter()
const gestures = useShortcut('dock')
const start = useDrag()
function dockDown(event: PointerEvent) {
  if (!gestures.value || !props.showFab || document.querySelector('dialog[open]')) return
  const bar = event.currentTarget as HTMLElement
  const motion = slide(bar, 'y', 30)
  start(event, {
    axis: 'y',
    hold: (event.target as Element).closest('.cl-tab:first-of-type')
      ? () => { void router.push('/settings') } : undefined,
    draw: y => motion.draw(Math.min(0, y * .55)),
    end(y, speed, cancelled) {
      motion.reset()
      // 保留真实 pointerup 调用栈，绝不等回弹、路由或 nextTick。
      if (!cancelled && reached(-y, -speed, 48)) {
        emit('add')
        rememberGesture('dock')
      }
    },
  })
}
</script>

<template>
  <nav class="cl-tabbar cl-glass-nav" aria-label="主导航" :style="{ '--phase': progress }"
    :class="{ paging: progress !== undefined, lift, compact, quick: gestures && showFab }"
    @pointerdown="dockDown" @contextmenu="gestures && showFab && $event.preventDefault()">
    <RouterLink :draggable="gestures && showFab ? false : undefined" class="cl-tab" active-class="cl-tab--active" to="/">
      <svg class="cl-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
        <path d="M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4" />
      </svg>
      <span class="cl-tab-label">账本</span>
    </RouterLink>

    <button v-if="showFab" class="cl-fab" type="button" aria-label="记一笔" @click="emit('add')">
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5.5v13M5.5 12h13" />
      </svg>
    </button>

    <RouterLink :draggable="gestures && showFab ? false : undefined" class="cl-tab" active-class="cl-tab--active" to="/statistics">
      <svg class="cl-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4.5 19.5h15" />
        <path d="M8.5 16V11M12.5 16V6.5M16.5 16v-3" />
      </svg>
      <span class="cl-tab-label">统计</span>
    </RouterLink>


  </nav>
</template>

<style scoped>
.cl-tabbar {
  position: fixed;
  z-index: var(--cl-z-tabbar);
  left: var(--cl-tabbar-inset);
  right: var(--cl-tabbar-inset);
  bottom: calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom));
  margin-inline: auto;
  max-width: calc(var(--cl-page-max) - var(--cl-tabbar-inset) * 2);
  height: var(--cl-tabbar-height);
  display: flex;
  align-items: center;
  padding: 5px var(--cl-space-2);
  border-radius: var(--cl-radius-pill);
  overscroll-behavior: contain;
}

.cl-tab {
  position: relative;
  isolation: isolate;
  flex: 1 1 0;
  min-width: var(--cl-hit-min);
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border-radius: var(--cl-radius-pill);
  color: var(--cl-text-4);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-medium);
  -webkit-tap-highlight-color: transparent;
  transition:
    color var(--cl-dur-state) var(--cl-ease-standard),
    background-color var(--cl-dur-press) var(--cl-ease-press);
}

/* 选中态由 ::before 绘制，不增加 DOM；浅层冰川青 + 细描边 + 柔影。 */
.cl-tab::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: var(--cl-space-2) var(--cl-space-2);
  border-radius: var(--cl-radius-md);
  background: var(--cl-tab-active-bg);
  box-shadow: inset 0 0 0 1px var(--cl-tab-active-border), var(--cl-shadow-1);
  opacity: 0;
  transform: scale(.94);
  transition:
    opacity var(--cl-dur-state) var(--cl-ease-standard),
    transform var(--cl-dur-state) var(--cl-ease-standard);
}

.cl-tab--active::before {
  opacity: 1;
  transform: scale(1);
}

.cl-tab:active {
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
}

.cl-tab:focus-visible {
  outline-offset: -3px;
}

.cl-tab--active {
  color: var(--cl-accent);
  font-weight: var(--cl-weight-semibold);
}

.cl-tab-icon {
  width: var(--cl-space-6);
  height: var(--cl-space-6);
  transition: transform var(--cl-dur-state) var(--cl-ease-standard);
}

.cl-tab--active .cl-tab-icon {
  transform: translateY(-1px);
}

.cl-tab-label {
  white-space: nowrap;
}

/* 柔拟物 FAB：冰川青→午夜蓝实体，内沿高光 + 下沉反馈；不清空可读标签。 */
.cl-fab {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: var(--cl-fab-size);
  height: var(--cl-fab-size);
  margin-inline: var(--cl-space-1);
  border: 1px solid var(--cl-fab-ring);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-fab-surface);
  color: var(--cl-fab-ink);
  box-shadow: var(--cl-shadow-fab);
  -webkit-tap-highlight-color: transparent;
  transition:
    box-shadow var(--cl-dur-press) var(--cl-ease-press),
    transform var(--cl-dur-press) var(--cl-ease-press);
}

@media (prefers-reduced-motion: no-preference) {
  .cl-fab svg { transition: transform 150ms var(--cl-ease-press); }
  .cl-fab:active svg { transform: rotate(45deg) scale(.9); }
}
.cl-fab:active {
  background: var(--cl-accent-fill-pressed);
  box-shadow: var(--cl-shadow-pressed);
  transform: translateY(1px) scale(var(--cl-press-scale));
}

@media (max-width: 359px) {
  .cl-tabbar { padding-inline: 6px; }
  .cl-tab::before { inset-inline: 5px; }
  .cl-fab { margin-inline: 2px; }
}
.cl-tabbar:has(.cl-fab) {
  max-width: 296px;
  padding: 5px 6px;
}
.cl-tabbar:has(.cl-fab) .cl-tab::before {
  inset: 0;
  border-radius: var(--cl-radius-pill);
}
.cl-tabbar { border: 1px solid transparent; }
.cl-tabbar::before {
  content: '';
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  z-index: -1;
  pointer-events: none;
}
.quick { touch-action: pinch-zoom; -webkit-touch-callout: none; user-select: none; }
.quick .cl-tab { -webkit-touch-callout: none; }
@media (prefers-reduced-motion: no-preference) {
  .cl-tabbar::before,
  .cl-tab-label,
  .cl-tab-icon,
  .cl-tab::before {
    transition: transform var(--cl-dur-state) ease-out, opacity var(--cl-dur-state) ease-out;
  }
  .compact:not(:focus-within)::before { transform: scale(.86, .82); box-shadow: var(--cl-shadow-1); }
  .compact:not(:focus-within) .cl-tab::before { transform: scale(.58, .8); }
  .compact:not(:focus-within) .cl-tab-label { opacity: 0; transform: translateY(-5px); }
  .compact:not(:focus-within) .cl-tab-icon { transform: translateY(9px); }
}
.paging .cl-tab::before { opacity: 0; }
.paging::after {
  content: '';
  position: absolute;
  z-index: 0;
  pointer-events: none;
  inset: 5px auto 5px 6px;
  width: calc((100% - 12px - var(--cl-fab-size) - 2 * var(--cl-space-1)) / 2);
  transform: translateX(calc(var(--phase) * (100% + var(--cl-fab-size) + 2 * var(--cl-space-1))));
  border-radius: var(--cl-radius-pill);
  background: var(--cl-tab-active-bg);
  box-shadow: inset 0 0 0 1px var(--cl-tab-active-border);
}
.paging .cl-tab, .paging .cl-fab { position: relative; z-index: 1; }
.paging.compact:not(:focus-within)::after { scale: .58 .8; transform-origin: calc(50% + var(--phase) * (100% + var(--cl-fab-size) + 2 * var(--cl-space-1))) center; }
.lift .cl-fab { animation: guide-rise 800ms ease-in-out; }
@keyframes guide-rise { 45% { translate: 0 -9px; } 75% { translate: 0 2px; } }
</style>
