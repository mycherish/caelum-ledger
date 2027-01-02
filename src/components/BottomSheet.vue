<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

/**
 * 通用 Modal 对话框（原生 <dialog>，Phase 1.4.4a 起从底部 Sheet 改为 Modal）：
 * - 自带 top-layer、焦点陷阱、背景 inert、Esc（cancel 事件），不引第三方库；
 * - 面板与遮罩都**不模糊**（05 §11.4 / §1.1）：遮罩只有 --cl-scrim，代码里不许出现 backdrop-filter；
 * - 打开时锁住背景滚动（html.cl-sheet-open），关闭后恢复并把焦点还给触发元素；
 * - 移动端近全屏（保留状态栏安全区与左右间距）、桌面端居中，内部 body 独立滚动、header/footer 固定；
 * - **Teleport 到 body**：原生 dialog 虽然进入 top-layer，但若仍留在账本页的滚动容器
 *   （.cl-scroll 带 -webkit-overflow-scrolling: touch）里，iOS WebKit 的命中测试会偏移，
 *   出现「控件可见但点不到」；挂到 body 下从结构上消除该风险（1.4.4a P0 根因修复）。
 * - 退场动画（--cl-dur-view）、busy 拦截、initialFocus、keyboardInset 让 Modal 底边跟着软键盘上移；
 *   不再提供下滑关闭（Modal 形态下取消 / Esc / 遮罩 / 系统返回是可靠关闭路径）。
 */
export type SheetCloseReason = 'cancel' | 'backdrop' | 'esc'

const props = withDefaults(
  defineProps<{
    /** 是否打开（v-model:open） */
    open: boolean
    /** 标题（读屏与可见标题共用） */
    title: string
    cancelLabel?: string
    /** form：记账类（遮罩默认不关闭）；confirm：确认类（遮罩关闭 = 取消） */
    variant?: 'form' | 'confirm'
    /** 覆盖默认行为：点遮罩是否关闭 */
    closeOnBackdrop?: boolean
    /** Esc 是否关闭 */
    closeOnEsc?: boolean
    /** 容器外观：record 使用底部紧凑表单布局 */
    appearance?: 'default' | 'record'
    /** 提交/删除中：所有用户发起的关闭路径失效（父组件仍可主动把 open 置 false） */
    busy?: boolean
    /** 打开后的初始焦点：form 用 panel（读屏读出标题），confirm 用取消按钮 */
    initialFocus?: 'panel' | 'cancel'
    /** 软键盘高度（px）：>0 时面板底部贴到键盘上沿，内部滚动区自动收缩 */
    keyboardInset?: number
    /** visualViewport.offsetTop（px）：iOS 键盘使可视视口下移时，面板顶边要同步下移 */
    keyboardOffsetTop?: number
    /**
     * 是否 Teleport 到 body（默认 true）。生产环境必须为 true：dialog 留在账本滚动容器内会触发
     * iOS WebKit 的 top-layer 命中偏移（1.4.4a P0）。测试/嵌入式场景可置 false 以在原地渲染。
     */
    teleport?: boolean
  }>(),
  { variant: 'form', closeOnBackdrop: undefined, closeOnEsc: true, busy: false, initialFocus: 'panel', keyboardInset: 0, keyboardOffsetTop: 0, teleport: true, appearance: 'default' },
)

const emit = defineEmits<{
  'update:modelValue': [open: boolean]
  /** 用户请求关闭；父组件决定是否真的关（例如有未保存内容时可拦下） */
  close: [reason: SheetCloseReason]
  /** 已经关闭（原生 close 之后），适合在这里清理草稿/恢复焦点 */
  closed: []
}>()

const dialogRef = ref<HTMLDialogElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const bodyRef = ref<HTMLElement | null>(null)
const cancelRef = ref<HTMLButtonElement | null>(null)
const titleId = useId()
const closing = ref(false)
let restoreFocus: HTMLElement | null = null
let finished = false
let exitTimer: number | undefined

const canCloseOnBackdrop = computed(
  () => props.closeOnBackdrop ?? props.variant !== 'form',
)
const hasKeyboardInset = computed(() => props.keyboardInset > 0)
const sheetClasses = computed(() => [
  'cl-sheet',
  `cl-sheet--${props.variant}`,
  {
    'cl-sheet--closing': closing.value,
    'cl-sheet--keyboard': hasKeyboardInset.value,
    'cl-sheet--record': props.appearance === 'record',
  },
])
const sheetStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {}
  if (hasKeyboardInset.value) {
    style['--cl-sheet-kb'] = `${Math.round(props.keyboardInset)}px`
    if (props.keyboardOffsetTop > 0) style['--cl-sheet-vv-top'] = `${Math.round(props.keyboardOffsetTop)}px`
  }
  return style
})

function setScrollLock(locked: boolean) {
  document.documentElement.classList.toggle('cl-sheet-open', locked)
}

function prefersReducedMotion(): boolean {
  if (document.documentElement.hasAttribute('data-reduce-motion')) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 退场时长取 --cl-dur-view（320ms，减少动效时为 0）；读不到就退回 320。 */
function exitDurationMs(): number {
  if (prefersReducedMotion()) return 0
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--cl-dur-view').trim()
  const value = Number.parseFloat(raw)
  return Number.isFinite(value) && value > 0 ? value : 320
}

function focusInitial() {
  void nextTick(() => {
    if (props.initialFocus === 'cancel') cancelRef.value?.focus()
    else panelRef.value?.focus()
  })
}

/** 切换表单后回到开头，避免沿用上一张表单的滚动位置和焦点。 */
function focusStart() {
  if (bodyRef.value) bodyRef.value.scrollTop = 0
  panelRef.value?.focus({ preventScroll: true })
}

defineExpose({ focusStart, openFromGesture })

/** 进入 top layer 并锁滚动；只做同步 DOM 工作，不在这里排任何 focus 回调。 */
function presentDialog(): HTMLDialogElement | null {
  const dialog = dialogRef.value
  if (!dialog || dialog.open) return null
  const active = document.activeElement
  restoreFocus = active instanceof HTMLElement ? active : null
  finished = false
  closing.value = false
  if (typeof dialog.showModal === 'function') {
    try {
      dialog.showModal()
    } catch {
      dialog.setAttribute('open', '')
    }
  } else {
    // 极老 WebView 没有 showModal：退化为普通定位弹层（样式类不变，见 05 §11.9）
    dialog.setAttribute('open', '')
  }
  setScrollLock(true)
  return dialog
}

function openSheet() {
  if (presentDialog()) focusInitial()
}

/**
 * 手势入口：调用方紧接着在同一个 click 调用栈里 focus 真正的金额 input。
 * 不在这里先排 nextTick 聚焦 panel/cancel，避免 Modal 的默认初始焦点抢走手势上下文。
 */
function openFromGesture(): boolean {
  return presentDialog() !== null
}

/** 关闭：先播退场动画，结束后再真正 close（立即关闭场景时由调用方置 0 时长）。 */
function closeSheet() {
  const dialog = dialogRef.value
  if (!dialog) return
  if (!dialog.open) {
    finishOnce()
    return
  }
  if (closing.value) return
  const duration = exitDurationMs()
  if (duration <= 0) {
    closeNow()
    return
  }
  closing.value = true
  exitTimer = window.setTimeout(closeNow, duration + 20)
}

function closeNow() {
  if (exitTimer) {
    window.clearTimeout(exitTimer)
    exitTimer = undefined;
  }
  closing.value = false
  const dialog = dialogRef.value
  if (dialog && dialog.open && typeof dialog.close === 'function') {
    dialog.close() // 原生 close 事件里统一收尾
  } else {
    dialog?.removeAttribute('open')
    finishOnce()
  }
}

function finishOnce() {
  if (finished) return
  finished = true;
  closing.value = false;
  setScrollLock(false);
  if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus()
  restoreFocus = null;
  emit('closed');
}

function requestClose(reason: SheetCloseReason) {
  if (props.busy) return;
  if (reason === 'backdrop' && !canCloseOnBackdrop.value) return
  if (reason === 'esc' && !props.closeOnEsc) return
  emit('close', reason)
  emit('update:modelValue', false)
}

function onDialogClick(event: MouseEvent) {
  // 点遮罩时事件目标是 <dialog> 本身；面板内的点击会被 panel 吞掉
  if (event.target === dialogRef.value) requestClose('backdrop')
}

function onCancel(event: Event) {
  event.preventDefault()
  requestClose('esc')
}

function onNativeClose() {
  finishOnce()
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) openSheet()
    else closeSheet()
  },
  { flush: 'post' },
)

onMounted(() => {
  if (props.open) openSheet()
})

onBeforeUnmount(() => {
  if (exitTimer) window.clearTimeout(exitTimer)
  setScrollLock(false)
  const dialog = dialogRef.value
  if (dialog?.open && typeof dialog.close === 'function') dialog.close()
})
</script>

<template>
  <Teleport to="body" :disabled="!teleport">
  <dialog
    ref="dialogRef"
    :class="sheetClasses"
    :style="sheetStyle"
    :aria-labelledby="titleId"
    aria-modal="true"
    @click="onDialogClick"
    @cancel="onCancel"
    @close="onNativeClose"
  >
    <div ref="panelRef" class="cl-sheet-panel" tabindex="-1">
      <slot name="handle" />
      <header class="cl-sheet-head">
        <button ref="cancelRef" class="cl-sheet-cancel" type="button" @click="requestClose('cancel')">{{ cancelLabel ?? '取消' }}</button>
        <h2 :id="titleId" class="cl-sheet-title" :class="{ 'cl-visually-hidden': $slots.center }">{{ title }}</h2>
        <slot name="center" />
        <div class="cl-sheet-actions">
          <slot name="actions"><span class="cl-sheet-spacer" aria-hidden="true" /></slot>
        </div>
      </header>

      <div ref="bodyRef" class="cl-sheet-body">
        <slot />
      </div>

      <footer v-if="$slots.footer" class="cl-sheet-foot">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
  </Teleport>
</template>

<style>
/* 非 scoped：::backdrop 无法被 scoped 属性命中；所有选择器都以 .cl-sheet 前缀隔离 */
.cl-sheet {
  position: fixed;
  top: calc(var(--cl-safe-top) + var(--cl-space-2));
  bottom: calc(var(--cl-safe-bottom) + var(--cl-space-2) + var(--cl-sheet-kb, 0px));
  left: var(--cl-space-3);
  right: var(--cl-space-3);
  margin: 0 auto;
  width: auto;
  max-width: var(--cl-page-max);
  height: auto;
  max-height: none;
  padding: 0;
  border: 0;
  border-radius: var(--cl-radius-sheet);
  background: var(--cl-bg-elevated);
  color: var(--cl-text-1);
  box-shadow: var(--cl-shadow-modal);
  overflow: hidden;
}

/* form：近全屏 Modal，内部 body 独立滚动，header/footer 固定 */
/* 软键盘打开：Modal 底边贴到键盘上沿，高度同步收缩（键盘高度由 RecordSheet 写入 --cl-sheet-kb） */
.cl-sheet--keyboard {
  top: calc(var(--cl-safe-top) + var(--cl-space-2) + var(--cl-sheet-vv-top, 0px));
  bottom: calc(var(--cl-safe-bottom) + var(--cl-space-2) + var(--cl-sheet-kb, 0px));
}

.cl-sheet--record {
  margin-top: auto;
  height: fit-content;
  max-height: calc(100% - var(--cl-safe-top) - var(--cl-safe-bottom) - 16px - var(--cl-sheet-kb, 0px) - var(--cl-sheet-vv-top, 0px));
  background: var(--cl-bg);
}
.cl-sheet--record .cl-sheet-head { padding: 10px 12px 0; }
.cl-sheet--record .cl-sheet-body { padding: 4px var(--cl-space-4) var(--cl-space-2); }
.cl-sheet--record .cl-sheet-head, .cl-sheet--record .cl-sheet-foot { border: 0; }
.cl-sheet--record .cl-sheet-foot::before { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .cl-sheet--record[open]:not(.cl-sheet--closing) { animation-duration: 220ms; }
  .cl-sheet--record[open]:not(.cl-sheet--closing) > .cl-sheet-panel {
    animation: cl-record-enter 220ms cubic-bezier(.2,.8,.25,1) both;
    transform-origin: bottom center;
  }
}
@keyframes cl-record-enter {
  from { opacity: .45; transform: translateY(26px) scale(.99); }
  to { opacity: 1; transform: none; }
}

/* 原生键盘打开后，可视高度明显变小。记账 Hero 只收紧装饰和金额字阶，
   保留类型切换、金额输入与当前分类的可见层级，减少首次滚动成本。 */
@media (max-width: 639px) {
  .cl-sheet--keyboard.cl-sheet--record .cl-amount-hero {
    gap: var(--cl-space-2);
    padding: 0;
  }



  .cl-sheet--keyboard.cl-sheet--record .cl-amount-value {
    font-size: clamp(40px, 12vw, 48px);
  }

  .cl-sheet--keyboard.cl-sheet--record .cl-amount-value--compact {
    font-size: clamp(28px, 8.8vw, 34px);
  }
}

.cl-sheet[open] {
  display: flex;
  flex-direction: column;
  animation: cl-sheet-in var(--cl-dur-sheet) var(--cl-ease-sheet) both;
}

/* 退场：整体淡出 + 遮罩淡出（--cl-dur-view = 320ms；减少动效时为 0，直接消失） */
.cl-sheet--closing[open] {
  animation: cl-sheet-out var(--cl-dur-view) var(--cl-ease-standard) both;
}

/* 遮罩：纯压暗，无 blur（这是本设计最容易被做错的一处） */
.cl-sheet::backdrop {
  background: var(--cl-scrim);
  animation: cl-sheet-backdrop-in var(--cl-dur-state) var(--cl-ease-standard) both;
}

.cl-sheet--closing[open]::backdrop {
  animation: cl-sheet-backdrop-out var(--cl-dur-view) linear both;
}

@media (prefers-reduced-motion: no-preference) {
  .cl-sheet--record.cl-sheet--closing[open] > .cl-sheet-panel { animation: cl-record-out var(--cl-dur-view) both; }
}
@keyframes cl-record-out {
  0%, 38% { opacity: 1; transform: none; }
  100% { opacity: 0; transform: translateY(40px); }
}

@keyframes cl-sheet-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes cl-sheet-out {
  from { opacity: 1; }
  to { opacity: 0; }
}

@keyframes cl-sheet-backdrop-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes cl-sheet-backdrop-out {
  from { opacity: 1; }
  to { opacity: 0; }
}

.cl-sheet-panel {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  outline: none;
}

.cl-sheet-head {
  display: grid;
  flex: none;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  min-height: var(--cl-nav-height);
  padding-inline: var(--cl-space-5);
  /* 1.4.4c：header / footer 与内容区分色（同一 --cl-bg 顶栏与键盘托盘），body 留在 elevated 纸面 */
  background: var(--cl-bg);
  /* 1.4.4c：header 与滚动 body 之间用发丝线分层（不给 Modal 加 blur/阴影堆叠） */
  border-block-end: var(--cl-hairline) solid var(--cl-line);
}

.cl-sheet-cancel {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  margin-inline-start: calc(var(--cl-space-1) * -1);
  padding-inline: var(--cl-space-1);
  border-radius: var(--cl-radius-sm);
  color: var(--cl-accent);
  font-size: var(--cl-fs-body);
  line-height: var(--cl-lh-body);
  font-weight: var(--cl-weight-medium);
}

.cl-sheet-cancel:active {
  background: var(--cl-fill-1);
}

.cl-sheet-title {
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
  font-weight: var(--cl-weight-semibold);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cl-sheet-actions {
  display: inline-flex;
  justify-self: end;
  align-items: center;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
}

.cl-sheet-spacer {
  display: block;
  min-width: var(--cl-hit-min);
}

.cl-sheet-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  /* 底部留余量：分类网格滚到底时不贴住 footer */
  padding: var(--cl-space-2) var(--cl-space-5) var(--cl-space-5);
  scroll-padding-block: var(--cl-space-3);
}

/* 滚动区里的直接子项不参与收缩：内容超长时由 body 自己滚，而不是压扁表单 */
.cl-sheet-body > * {
  flex: 0 0 auto;
}

.cl-sheet-foot {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: var(--cl-space-2);
  /* Modal 底边已经在安全区之上，footer 不再重复叠加 safe-bottom */
  padding: var(--cl-space-2) var(--cl-space-5) var(--cl-space-3);
  background: var(--cl-bg);
  /* 1.4.4c：footer 与滚动内容之间用同一条发丝线收口，内容滚到键区下方也有清晰边界 */
  border-block-start: var(--cl-hairline) solid var(--cl-line);
  /* 发丝线上方 20px 的内容渐隐到 Modal 底色：滚动截断不再像「切掉半个控件」 */
  position: relative;
}

.cl-sheet-foot::before {
  content: '';
  position: absolute;
  right: 0;
  bottom: 100%;
  left: 0;
  height: var(--cl-space-3);
  pointer-events: none;
  background: linear-gradient(to bottom, transparent, var(--cl-bg));
}

/* confirm 变体高度随内容（记账删除确认由 RecordSheet 内部切换，不使用该变体） */
.cl-sheet--confirm {
  bottom: auto;
  height: auto;
  max-height: calc(100dvh - var(--cl-safe-top) - var(--cl-safe-bottom) - 2 * var(--cl-space-2));
}

/* 桌面端：居中 Modal，限制最大宽高；body 仍独立滚动、footer 固定 */
@media (min-width: 640px) {
  .cl-sheet {
    top: 0;
    bottom: 0;
    left: 0;
    right: 0;
    width: min(calc(100% - 2 * var(--cl-space-8)), var(--cl-page-max));
    height: min(calc(100dvh - 2 * var(--cl-space-8)), 880px);
    margin: auto;
  }

  .cl-sheet--keyboard {
    height: min(calc(100dvh - 2 * var(--cl-space-8) - var(--cl-sheet-kb, 0px)), 880px);
  }

  .cl-sheet--confirm {
    top: var(--cl-space-8);
    bottom: auto;
    height: auto;
    max-height: calc(100dvh - 2 * var(--cl-space-8));
  }

  /* 桌面端：键区与主按钮不铺满 640px，收成 440px 的居中操作区 */
  .cl-sheet-foot {
    align-items: center;
  }

  .cl-sheet-foot > * {
    width: 100%;
    max-width: 440px;
  }
}
</style>
