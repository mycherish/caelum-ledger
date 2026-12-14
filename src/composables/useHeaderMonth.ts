import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'
import { currentMonthKey, shiftMonthKey } from '../domain/date'

/**
 * 顶栏月份胶囊与页面共享的月份状态。
 *
 * 为什么用 provide/inject 而不是全局 store：全站只有一处壳，月份只被当前页面消费，
 * 引入 Pinia/单例会把「页面局部状态」变成全局状态（08 §2.4 明确不引入 store）。
 * 页面在 setup 里 inject 后自行 watch，数据加载仍然留在页面内。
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

/** App.vue 调用：创建并向下提供顶栏月份 */
export function provideHeaderMonth(initial = currentMonthKey()): HeaderMonthContext {
  const month = ref(initial)
  const context: HeaderMonthContext = {
    month,
    set(value) { month.value = value },
    shift(delta) { month.value = shiftMonthKey(month.value, delta) },
    reset() { month.value = currentMonthKey() },
  }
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
