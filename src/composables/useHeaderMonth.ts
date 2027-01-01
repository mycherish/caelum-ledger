import { inject, onMounted, onUnmounted, provide, ref, type InjectionKey, type Ref } from 'vue'
import { currentMonthKey, shiftMonthKey } from '../domain/date'

export interface HeaderMonthContext {
  month: Ref<string>
  current: Readonly<Ref<string>>
  set(value: string): void
  shift(delta: number): void
  reset(): void
}

export const HEADER_MONTH_KEY: InjectionKey<HeaderMonthContext> = Symbol('cl-header-month')

/** 账本和统计共享本次会话的选择。冷启动始终从本地当前月开始。 */
export function provideHeaderMonth(): HeaderMonthContext {
  const current = ref(currentMonthKey())
  const month = ref(current.value)
  let timer: number | undefined

  function sync() {
    const next = currentMonthKey()
    // 只让原来停在本月的页面跟随日历，保留用户正在查阅的历史月份。
    if (month.value === current.value) month.value = next
    current.value = next
  }

  function schedule() {
    window.clearTimeout(timer)
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    sync()
    timer = window.setTimeout(schedule, Math.max(0, midnight.getTime() - Date.now()))
  }

  function onVisible() {
    if (document.visibilityState === 'visible') schedule()
  }

  onMounted(() => {
    schedule()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', schedule)
    window.addEventListener('focus', schedule)
  })
  onUnmounted(() => {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', schedule)
    window.removeEventListener('focus', schedule)
  })

  const context: HeaderMonthContext = {
    month,
    current,
    set(value) {
      month.value = value
    },
    shift(delta) {
      month.value = shiftMonthKey(month.value, delta)
    },
    reset() {
      sync()
      month.value = current.value
    },
  }
  provide(HEADER_MONTH_KEY, context)
  return context
}

export function useHeaderMonth(): HeaderMonthContext | null {
  return inject(HEADER_MONTH_KEY, null)
}
