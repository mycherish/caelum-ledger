import type { InjectionKey, Ref } from 'vue'

/** Phase 2.1.3：首页/账本页在真实 click 中同步唤起金额输入的手势上下文。 */
export interface RecordGestureRequest {
  initialDate?: string
  editingId?: string
  refundId?: string
}

export interface RecordGestureSheetHandle {
  /** 必须在用户 click 的同步调用栈里调用：showModal + 金额 input.focus 都不先 await。 */
  openFromGesture(options?: RecordGestureRequest): boolean
  canLeaveRoute(): boolean
  isOpen(): boolean
  /** 路由已离开 /record（如浏览器返回）时只负责关闭常驻 Modal，不再回推路由。 */
  dismissAfterRouteLeave(): void
}

export interface RecordGestureContext {
  active: Ref<boolean>
  sheet: Ref<RecordGestureSheetHandle | null>
  open(options?: RecordGestureRequest): boolean
}

export const RECORD_GESTURE_CONTEXT: InjectionKey<RecordGestureContext> = Symbol('caelum-record-gesture')
