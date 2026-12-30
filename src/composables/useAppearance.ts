import { ref } from 'vue'

export const themes = [
  { id: 'original', label: '原有配色', description: '深海蓝与冰川青 · 跟随系统' },
  { id: 'apricot', label: '杏桃晨曦', description: '暖米白与陶土橙 · 浅色' },
  { id: 'iris', label: '暮色星岚', description: '炭黑与薰衣草紫 · 深色' },
  { id: 'auto', label: '晨曦与星岚', description: '浅色用杏桃晨曦，深色用暮色星岚 · 跟随系统' },
] as const

type Theme = (typeof themes)[number]['id']
const themeKey = 'caelum.ui.theme'
const motionKey = 'caelum.ui.reduce-motion'
const theme = ref<Theme>('original')
const reducedMotion = ref(false)
const themeColors = { apricot: '#F7F4ED', iris: '#15141C' }

let systemDark: MediaQueryList | undefined

function applyAppearance() {
  const active = theme.value === 'auto' ? (systemDark?.matches ? 'iris' : 'apricot') : theme.value
  document.documentElement.dataset.theme = active
  document.documentElement.toggleAttribute('data-reduce-motion', reducedMotion.value)
  const overrides = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  for (const meta of overrides) {
    meta.dataset.originalColor ??= meta.content
    meta.content = active === 'original' ? meta.dataset.originalColor : themeColors[active]
  }
}

function onSystemAppearanceChange() {
  if (theme.value === 'auto') applyAppearance()
}

export function initializeAppearance() {
  systemDark?.removeEventListener('change', onSystemAppearanceChange)
  systemDark = window.matchMedia?.('(prefers-color-scheme: dark)')
  systemDark?.addEventListener('change', onSystemAppearanceChange)
  try {
    const saved = localStorage.getItem(themeKey)
    theme.value = themes.find((item) => item.id === saved)?.id ?? 'original'
    reducedMotion.value = localStorage.getItem(motionKey) === 'true'
  } catch {
    /* 存储不可用时使用默认外观 */
  }
  applyAppearance()
}

export function useAppearance() {
  function setTheme(value: Theme) {
    theme.value = value
    applyAppearance()
    try {
      localStorage.setItem(themeKey, value)
    } catch {
      /* 当前页面外观仍可切换 */
    }
  }
  function setReducedMotion(value: boolean) {
    reducedMotion.value = value
    applyAppearance()
    try {
      localStorage.setItem(motionKey, String(value))
    } catch {
      /* 当前页面仍可减少动画 */
    }
  }
  return { theme, reducedMotion, setTheme, setReducedMotion }
}
