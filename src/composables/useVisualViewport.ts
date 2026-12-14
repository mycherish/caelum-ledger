import { onBeforeUnmount, onMounted, ref } from 'vue'
import { isKeyboardOpen, keyboardHeight } from '../components/keyboard-viewport'

/**
 * 监听 iOS 软键盘（visualViewport），返回键盘高度与是否弹出。
 * 只做「读视口 + 节流」；是否隐藏键区、如何收缩 Sheet 由消费方决定。
 * 用 rAF 节流：键盘动画期间 resize 事件非常密集，直接写响应式会掉帧。
 */
export function useVisualViewport() {
  const height = ref(0)
  const visible = ref(false)
  let frame = 0

  function read() {
    const viewport = window.visualViewport
    if (!viewport) {
      height.value = 0
      visible.value = false
      return
    }
    const next = keyboardHeight({
      layoutHeight: window.innerHeight,
      viewportHeight: viewport.height,
      offsetTop: viewport.offsetTop,
    })
    height.value = next
    visible.value = isKeyboardOpen(next)
  }

  function schedule() {
    if (frame) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      read()
    })
  }

  onMounted(() => {
    read()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('orientationchange', schedule)
  })

  onBeforeUnmount(() => {
    if (frame) window.cancelAnimationFrame(frame)
    const viewport = window.visualViewport
    viewport?.removeEventListener('resize', schedule)
    viewport?.removeEventListener('scroll', schedule)
    window.removeEventListener('orientationchange', schedule)
  })

  return { keyboardHeight: height, keyboardOpen: visible }
}
