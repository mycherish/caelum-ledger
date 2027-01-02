import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { rememberGesture } from './useGestureGuide'
import { cancelGesture, reduceMotion } from './useLedgerGestures'

export function pageOffset(distance: number, width: number, stats: boolean) {
  const outward = stats ? distance < 0 : distance > 0
  return outward ? 38 * Math.tanh(distance / 155) : Math.max(-width, Math.min(width, distance))
}

export function shouldTurn(distance: number, speed: number, width: number) {
  return speed > -.45 && (distance >= width * .3 || (distance >= 30 && speed > .52))
}

export function usePager() {
  const route = useRoute()
  const router = useRouter()
  const stats = computed(() => route.path === '/statistics')
  const current = computed(() => route.matched[0]?.path ?? route.path)
  const offset = ref(0)
  const width = ref(1)
  const progress = computed(() => Math.min(1, Math.max(0, Number(stats.value) - offset.value / width.value)))
  // 只在跟手和落位期间渲染相邻页。路由确认后保留目标页实例。
  const panes = computed(() => {
    const path = current.value
    return (stats.value ? offset.value > 0 : path === '/' && offset.value < 0)
      ? ['/', '/statistics'] : [path]
  })
  let frame = 0
  let navigating = false

  function reset() {
    cancelAnimationFrame(frame)
    offset.value = 0
    navigating = false
  }
  function resize() {
    cancelGesture()
    reset()
  }
  window.addEventListener('resize', resize)
  watch(() => route.fullPath, reset, { flush: 'sync' })
  onBeforeUnmount(() => {
    reset()
    window.removeEventListener('resize', resize)
  })

  function animate(target: number, complete: () => void, duration: number) {
    cancelAnimationFrame(frame)
    const from = offset.value
    const start = performance.now()
    function tick(time: number) {
      const t = Math.min(1, Math.max(0, (time - start) / duration))
      const remaining = target ? (1 - t) ** 3 : (1 - t) ** 4 * (1 + 4 * t)
      offset.value = target + (from - target) * remaining
      if (t < 1) frame = requestAnimationFrame(tick)
      else complete()
    }
    if (reduceMotion() || from === target) complete()
    else frame = requestAnimationFrame(tick)
  }

  function finish(turn: boolean) {
    const sign = stats.value ? 1 : -1
    if (!turn) return animate(0, reset, 310)
    animate(sign * width.value, () => {
      rememberGesture('pages')
      navigating = true
      if (stats.value && window.history.state?.back === '/') router.back()
      else void router.push(stats.value ? '/' : '/statistics').then(failure => {
        if (failure) reset()
      }, reset)
    }, 275)
  }

  function drag(pageWidth: number) {
    const sign = stats.value ? 1 : -1
    let origin: number | undefined
    return {
      axis: 'x' as const,
      draw(x: number) {
        if (navigating) return
        cancelAnimationFrame(frame)
        origin ??= offset.value
        width.value = pageWidth
        offset.value = pageOffset(origin + x, pageWidth, stats.value)
      },
      end(x: number, speed: number, cancelled: boolean) {
        if (navigating) return
        width.value = pageWidth
        finish(!cancelled && shouldTurn(sign * ((origin ?? offset.value) + x), sign * speed, pageWidth))
      },
    }
  }

  function demo(pageWidth: number) {
    if (reduceMotion()) return
    width.value = pageWidth
    animate(-38, () => animate(0, reset, 430), 390)
  }
  return { stats, current, panes, progress, offset, reset, drag, demo }
}
