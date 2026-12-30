// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { initializeAppearance, useAppearance } from '../../src/composables/useAppearance'

afterEach(() => {
  const appearance = useAppearance()
  appearance.setTheme('original')
  appearance.setReducedMotion(false)
  localStorage.clear()
})

it('加载设备偏好，并允许回到原有系统配色', () => {
  localStorage.setItem('caelum.ui.theme', 'iris')
  localStorage.setItem('caelum.ui.reduce-motion', 'true')
  initializeAppearance()
  expect(document.documentElement.dataset.theme).toBe('iris')
  expect(document.documentElement.hasAttribute('data-reduce-motion')).toBe(true)
  useAppearance().setTheme('apricot')
  expect(localStorage.getItem('caelum.ui.theme')).toBe('apricot')
  useAppearance().setTheme('original')
  expect(document.documentElement.dataset.theme).toBe('original')
})

it('自动主题响应系统变化，并保留手动选择的单一主题', () => {
  const query = new EventTarget() as MediaQueryList
  let systemDark = false
  Object.defineProperty(query, 'matches', { get: () => systemDark })
  const original = window.matchMedia
  window.matchMedia = () => query
  try {
    localStorage.setItem('caelum.ui.theme', 'auto')
    initializeAppearance()
    expect(document.documentElement.dataset.theme).toBe('apricot')
    systemDark = true
    query.dispatchEvent(new Event('change'))
    expect(document.documentElement.dataset.theme).toBe('iris')
    expect(localStorage.getItem('caelum.ui.theme')).toBe('auto')
    useAppearance().setTheme('apricot')
    query.dispatchEvent(new Event('change'))
    expect(document.documentElement.dataset.theme).toBe('apricot')
  } finally {
    window.matchMedia = original
    initializeAppearance()
  }
})
