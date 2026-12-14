/**
 * iOS 软键盘与可视视口（visualViewport）的纯计算（不依赖 DOM，便于单测）。
 *
 * 键盘高度 = 布局视口高 − 可视视口高 − 可视视口顶部偏移；
 * 只在差值超过 100pt 时判定为「键盘已弹出」，避免工具栏伸缩造成的 1–2px 抖动误判。
 */
export interface ViewportMetrics {
  /** 布局视口高（window.innerHeight） */
  layoutHeight: number
  /** visualViewport.height */
  viewportHeight: number
  /** visualViewport.offsetTop（键盘/工具栏导致的向下偏移） */
  offsetTop: number
}

export const KEYBOARD_OPEN_THRESHOLD = 100

export function keyboardHeight({ layoutHeight, viewportHeight, offsetTop }: ViewportMetrics): number {
  if (![layoutHeight, viewportHeight, offsetTop].every((value) => Number.isFinite(value))) return 0
  return Math.max(0, Math.round(layoutHeight - viewportHeight - offsetTop))
}

export function isKeyboardOpen(height: number, threshold = KEYBOARD_OPEN_THRESHOLD): boolean {
  return Number.isFinite(height) && height > threshold
}
