import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { dragging, enabled, reduceMotion } from './useLedgerGestures'
import type { usePager } from './usePager'

const prefix = 'caelum.guide.42.'
const replay = ref(false)
export function replayGuide() { replay.value = true }

export function rememberGesture(kind: 'pages' | 'dock') {
  try { localStorage.setItem(prefix + kind, '1') } catch { /* 可继续操作 */ }
}

function seen(kind: string) {
  try { return localStorage.getItem(prefix + kind) === '1' } catch { return true }
}

export function useGestureGuide(pager: ReturnType<typeof usePager>, blocked: Ref<boolean>) {
  const route = useRoute()
  const message = ref('')
  const lift = ref(false)
  let timers: number[] = []
  let demonstrating = false
  let attempted = false

  function stop() {
    timers.forEach(clearTimeout)
    timers = []
    if (demonstrating) pager.reset()
    demonstrating = lift.value = false
    message.value = ''
  }
  function later(fn: () => void, ms: number) {
    timers.push(window.setTimeout(fn, ms))
  }
  function show(kind: 'pages' | 'dock') {
    if (document.hidden || blocked.value || dragging() || !enabled(kind)
      || document.querySelector('dialog[open],input:focus,textarea:focus,[role="menu"]')) return stop()
    const page = document.querySelector<HTMLElement>('.cl-scroll:not([inert])')
    if (!page || page.scrollTop || route.path !== '/') return stop()
    rememberGesture(kind)
    message.value = kind === 'pages' ? '← 左滑查看统计' : '↑ 上划底栏记一笔'
    if (!reduceMotion()) {
      if (kind === 'pages') {
        demonstrating = true
        pager.demo(page.clientWidth)
        later(() => { demonstrating = false }, 900)
      } else lift.value = true
    }
    later(() => { message.value = ''; lift.value = false }, 2500)
  }
  const events = ['pointerdown', 'wheel', 'keydown', 'visibilitychange']
  for (const event of events) document.addEventListener(event, stop, true)
  watch([() => route.fullPath, () => route.matched.length, blocked], () => {
    stop()
    if (!route.matched.length || route.path !== '/' || blocked.value || (attempted && !replay.value)) return
    attempted = true
    const again = replay.value
    replay.value = false
    const pages = enabled('pages') && (again || !seen('pages'))
    if (again) later(() => document.querySelector('.cl-scroll')?.scrollTo(0, 0), 550)
    if (pages) later(() => show('pages'), 1200)
    if (enabled('dock') && (again || !seen('dock'))) later(() => show('dock'), pages ? 4650 : 1400)
  }, { immediate: true })
  onBeforeUnmount(() => {
    stop()
    for (const event of events) document.removeEventListener(event, stop, true)
  })
  return { message, lift }
}
