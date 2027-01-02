import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'

const key = 'caelum.quickGestures'
export const gestures = ref(true)
export const gestureLabels = {
  calendar: '左右滑日历，上下拖星期栏或展开按钮',
  dock: '上划底栏记账，长按账本进设置',
  sheet: '下拉记账把手关闭',
  pages: '账单左滑看统计，统计右滑返回',
  compact: '滚动时收窄底栏',
}
type Area = keyof typeof gestureLabels
const disabled = reactive(new Set<string>())
export function enabled(area: Area) {
  return gestures.value && !disabled.has(area)
}
export function useShortcut(area: Area) {
  return computed(() => enabled(area))
}
export function setShortcut(area: Area, value: boolean) {
  if (value) disabled.delete(area)
  else disabled.add(area)
  try {
    localStorage.setItem(key + '.disabled', [...disabled].join(','))
  } catch { /* 仅当前会话生效 */ }
}
try {
  for (const area of localStorage.getItem(key + '.disabled')?.split(',') ?? []) {
    if (area) disabled.add(area)
  }
  gestures.value = localStorage.getItem(key) !== 'off'
} catch { /* 存储不可用时保留会话偏好 */ }

export function setGestures(value: boolean) {
  gestures.value = value
  try {
    localStorage.setItem(key, value ? 'on' : 'off')
  } catch { /* 当前页面仍然生效 */ }
}

export function reduceMotion() {
  return document.documentElement.hasAttribute('data-reduce-motion')
    || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

type Axis = 'x' | 'y'
export function axisOf(x: number, y: number) {
  if (Math.hypot(x, y) < 10) return 'pending'
  if (Math.abs(x) >= 1.35 * Math.abs(y)) return 'x'
  if (Math.abs(y) >= 1.35 * Math.abs(x)) return 'y'
  return 'diagonal'
}

export function reached(distance: number, speed: number, threshold: number, minimum = 24, flick = .55) {
  return distance >= threshold || (distance >= minimum && speed >= flick)
}

interface Drag {
  axis: Axis
  hold?: () => void
  draw: (distance: number) => void
  end: (distance: number, speed: number, cancelled: boolean) => void
}

let active: (() => void) | undefined
export function cancelGesture() { active?.() }
export function dragging() { return !!active }
watch([gestures, disabled], cancelGesture, { flush: 'sync' })

// 只屏蔽刚结束的这次拖动派发的 click，下一次触摸和键盘点击立即放行。
function suppressClick() {
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  const clear = () => controller.abort()
  window.addEventListener('pointerdown', clear, options)
  window.addEventListener('click', event => {
    if (!event.detail) return
    event.preventDefault()
    event.stopImmediatePropagation()
    clear()
  }, options)
  window.setTimeout(clear, 450)
}

export function useDrag() {
  let own: (() => void) | undefined
  onBeforeUnmount(() => own?.())
  return (start: PointerEvent, drag: Drag) => {
    if (!gestures.value || active || !start.isPrimary || start.button !== 0
      || start.clientX < 24 || start.clientX > window.innerWidth - 24
      || start.clientY >= window.innerHeight - 12) return
    const el = start.currentTarget as HTMLElement
    const id = start.pointerId
    const controller = new AbortController()
    const options = { capture: true, passive: true, signal: controller.signal }
    let locked = false
    let frame = 0
    let distance = 0
    let speed = 0
    let last = start.timeStamp
    let hold = 0

    function finish(cancelled: boolean, held = false) {
      if (controller.signal.aborted) return
      controller.abort()
      active = own = undefined
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id)
      if (locked || held) suppressClick()
      if (held) drag.hold?.()
      if (locked) drag.end(distance, speed, cancelled)
    }
    function cancel() { finish(true) }
    function move(event: PointerEvent) {
      if (event.pointerId !== id) return
      const x = event.clientX - start.clientX
      const y = event.clientY - start.clientY
      if (!locked) {
        if (Math.hypot(x, y) > 6) clearTimeout(hold)
        const axis = axisOf(x, y)
        if (axis === 'pending') return
        if (axis !== drag.axis) {
          suppressClick()
          return cancel()
        }
        locked = true
        if (el.hasPointerCapture?.(id) === false) {
          try { el.setPointerCapture(id) } catch { /* 合成事件或系统已释放，仍由窗口收尾 */ }
        }
      }
      const next = drag.axis === 'x' ? x : y
      if (next !== distance) {
        speed = (next - distance) / Math.max(event.timeStamp - last, 1)
        distance = next
        last = event.timeStamp
      }
      if (!frame && !reduceMotion()) frame = requestAnimationFrame(() => {
        frame = 0
        drag.draw(distance)
      })
    }
    function up(event: PointerEvent) {
      if (event.pointerId !== id) return
      move(event)
      if (event.timeStamp - last > 80) speed = 0
      finish(false)
    }
    active = own = cancel
    if (drag.hold) hold = window.setTimeout(() => finish(false, true), 500)
    window.addEventListener('pointermove', move, options)
    window.addEventListener('pointerup', up, options)
    window.addEventListener('pointerdown', cancel, options)
    window.addEventListener('pointercancel', cancel, options)
    window.addEventListener('lostpointercapture', event => {
      if (event.pointerId === id && event.target === el) cancel()
    }, options)
    // 只处理窗口失焦，按下另一行导致的按钮 blur 不应撤销新手势。
    window.addEventListener('blur', cancel, { signal: controller.signal })
    window.addEventListener('resize', cancel, options)
    document.addEventListener('visibilitychange', cancel, options)
  }
}

// 用独立 translate 保留面板已有的开合 transform。二次拖动从回弹当前位置接续。
const springs = new WeakMap<HTMLElement, Animation>()
export function slide(el: HTMLElement, axis: Axis, limit: number) {
  let value = ''
  let origin = 0
  const position = (n: number) => axis === 'x' ? n + 'px 0' : '0 ' + n + 'px'
  function draw(distance: number) {
    const spring = springs.get(el)
    if (spring) {
      origin = parseFloat(getComputedStyle(el).translate.split(' ')[axis === 'x' ? 0 : 1]) || 0
      spring.cancel()
      springs.delete(el)
    }
    value = position(origin + limit * Math.tanh(distance / limit))
    el.style.translate = value
  }
  function reset() {
    if (!value) return
    el.style.removeProperty('translate')
    if (reduceMotion() || !el.animate) return
    const animation = el.animate([{ translate: value }, { translate: '0px 0px' }], {
      duration: 260, easing: 'cubic-bezier(.2,.82,.32,1.1)',
    })
    springs.set(el, animation)
    animation.onfinish = () => { if (springs.get(el) === animation) springs.delete(el) }
    return animation
  }
  return { draw, reset }
}
