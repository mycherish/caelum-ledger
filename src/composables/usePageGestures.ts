import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { cancelGesture, dragging, useShortcut, reached, reduceMotion, slide, useDrag } from './useLedgerGestures'

export function usePageGestures() {
  const route = useRoute()
  const router = useRouter()
  const start = useDrag()
  const shrink = useShortcut('compact')
  const swipe = useShortcut('pages')
  const compact = ref(false)
  const hint = ref('')
  let previous = 0
  let travel = 0
  let userScrollUntil = 0
  let lastScroll = 0

  function resetDock() {
    compact.value = false
    travel = userScrollUntil = 0
  }
  watch([() => route.fullPath, shrink, swipe], () => {
    cancelGesture()
    resetDock()
  }, { flush: 'sync' })

  function scrolling(event: Event) {
    if (!shrink.value) return
    const el = event.currentTarget as HTMLElement
    if (performance.now() > userScrollUntil) {
      previous = el.scrollTop
      travel = 0
    }
    userScrollUntil = performance.now() + 250
  }

  function onScroll(event: Event) {
    const el = event.currentTarget as HTMLElement
    const top = el.scrollTop
    const delta = top - previous
    previous = top
    lastScroll = performance.now()
    if (!shrink.value || reduceMotion() || top <= 1 || top >= el.scrollHeight - el.clientHeight - 1) {
      return resetDock()
    }
    if (lastScroll > userScrollUntil || dragging() || document.querySelector('dialog[open], input:focus, textarea:focus, :focus-visible')) return
    userScrollUntil = lastScroll + 180
    if (travel * delta < 0) travel = 0
    travel += delta
    if (travel >= 48) compact.value = true
    if (travel <= -16) compact.value = false
  }

  function pageDown(event: PointerEvent) {
    if (!swipe.value || (userScrollUntil > performance.now() && performance.now() - lastScroll < 100)) return
    const target = event.target as Element
    const ledger = route.path === '/'
    if (ledger ? !target.closest('.cl-day, .ledger-empty') :
      route.path !== '/statistics' || !target.closest('.stats-overview, .stats-panel, .cl-empty')) return
    if (target.closest('input, textarea, select, label, a, [contenteditable], [role="group"], .trend, .trend-readout, .trend-slider, [aria-expanded], [role="menu"]')
      || document.querySelector('dialog[open], input:focus, textarea:focus') || window.getSelection()?.isCollapsed === false) return
    const page = event.currentTarget as HTMLElement
    for (let node = target; node && node !== page; node = node.parentElement!) {
      if (node.scrollWidth > node.clientWidth && /auto|scroll/.test(getComputedStyle(node).overflowX)) return
    }
    const sign = ledger ? -1 : 1
    const threshold = page.clientWidth / 4
    const motion = slide(page, 'x', 92)
    start(event, {
      axis: 'x',
      draw(x) {
        motion.draw(sign * x > 0 ? x : x * .08)
        hint.value = sign * x > 32 ? (ledger ? '统计' : '账本') : ''
      },
      end(x, speed, cancelled) {
        hint.value = ''
        motion.reset()
        if (cancelled || !reached(sign * x, sign * speed, threshold, 40, .6)) return
        if (!ledger && window.history.state?.back === '/') router.back()
        else void router.push(ledger ? '/statistics' : '/')
      },
    })
  }
  return { compact, hint, pageDown, scrolling, onScroll, resetDock }
}
