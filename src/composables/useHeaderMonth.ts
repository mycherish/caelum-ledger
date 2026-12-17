import { inject, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { currentMonthKey, shiftMonthKey } from '../domain/date'

/**
 * 顶栏月份胶囊与页面共享的月份状态。
 *
 * 为什么用 provide/inject 而不是全局 store：全站只有一处壳，月份只被当前页面消费，
 * 引入 Pinia/单例会把「页面局部状态」变成全局状态（08 §2.4 明确不引入 store）。
 * 页面在 setup 里 inject 后自行 watch，数据加载仍然留在页面内。
 *
 * 只把「用户最后查看的月份」保存为 UI 偏好，PWA 重进时恢复上次所在月份。
 * 这只是界面状态，不参与查询口径；账单仍全部从 IndexedDB 按 date 索引查询。
 */
export interface HeaderMonthContext {
  /** 顶栏展示的月份，'YYYY-MM' */
  month: Ref<string>
  /** 直接设为某个月份 */
  set(value: string): void
  /** 按月偏移（-1 上个月 / +1 下个月） */
  shift(delta: number): void
  /** 回到本月 */
  reset(): void
}

export const HEADER_MONTH_KEY: InjectionKey<HeaderMonthContext> = Symbol('cl-header-month')
export const HEADER_MONTH_STORAGE_KEY = 'caelum.ui.header-month'

type MonthStorage = Pick<Storage, 'getItem' | 'setItem'>
const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

function browserStorage(): MonthStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function readStoredMonth(storage: MonthStorage | null): string | null {
  if (!storage) return null
  try {
    const value = storage.getItem(HEADER_MONTH_STORAGE_KEY)
    return value && MONTH_KEY_PATTERN.test(value) ? value : null
  } catch {
    return null
  }
}

function writeStoredMonth(storage: MonthStorage | null, value: string): void {
  if (!storage || !MONTH_KEY_PATTERN.test(value)) return
  try {
    storage.setItem(HEADER_MONTH_STORAGE_KEY, value)
  } catch {
    /* 隐私模式或配额不足时只失去「记住上次月份」，当前切换与查询不受影响。 */
  }
}

/** App.vue 调用：创建并向下提供顶栏月份，默认恢复上次查看的月份。 */
export function provideHeaderMonth(initial?: string, storage: MonthStorage | null = browserStorage()): HeaderMonthContext {
  const month = ref(initial ?? readStoredMonth(storage) ?? currentMonthKey())
  const context: HeaderMonthContext = {
    month,
    set(value) { month.value = value },
    shift(delta) { month.value = shiftMonthKey(month.value, delta) },
    reset() { month.value = currentMonthKey() },
  }
  watch(month, (value) => writeStoredMonth(storage, value), { flush: 'sync' })
  provide(HEADER_MONTH_KEY, context)
  return context
}

/**
 * 页面调用：取用壳的月份状态。
 * 返回 null 表示没有壳（例如页面被单独挂载/测试），调用方应退回自己的局部 ref。
 */
export function useHeaderMonth(): HeaderMonthContext | null {
  return inject(HEADER_MONTH_KEY, null)
}
