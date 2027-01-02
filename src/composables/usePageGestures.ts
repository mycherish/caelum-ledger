import { ref, watch } from 'vue'
import { usePager } from './usePager'
import { useRoute } from 'vue-router'
import { cancelGesture, dragging, useShortcut, reduceMotion, useDrag } from './useLedgerGestures'

export function usePageGestures() {
  const route = useRoute()
  const pager = usePager()
  const start = useDrag()
  const shrink = useShortcut('compact')
  const swipe = useShortcut('pages')
  const compact = ref(false)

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
    start(event, pager.drag(page.parentElement?.clientWidth || page.clientWidth))
  }
  return { compact, pager, pageDown, scrolling, onScroll, resetDock }
}
