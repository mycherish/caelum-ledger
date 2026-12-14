import { describe, expect, it } from 'vitest'
import { isKeyboardOpen, keyboardHeight, KEYBOARD_OPEN_THRESHOLD } from '../../src/components/keyboard-viewport'

describe('keyboard-viewport', () => {
  it('可视视口没有变化时键盘高度为 0', () => {
    expect(keyboardHeight({ layoutHeight: 852, viewportHeight: 852, offsetTop: 0 })).toBe(0)
  })

  it('可视视口高度收缩时得到键盘高度', () => {
    expect(keyboardHeight({ layoutHeight: 852, viewportHeight: 508, offsetTop: 0 })).toBe(344)
    expect(keyboardHeight({ layoutHeight: 844, viewportHeight: 508, offsetTop: 0 })).toBe(336)
  })

  it('offsetTop 参与计算（工具栏/键盘导致的整体上移）', () => {
    expect(keyboardHeight({ layoutHeight: 852, viewportHeight: 508, offsetTop: 8 })).toBe(336)
    expect(keyboardHeight({ layoutHeight: 852, viewportHeight: 508, offsetTop: 12 })).toBe(332)
  })

  it('超过阈值才判定键盘弹出，负值与非法值不误判', () => {
    expect(KEYBOARD_OPEN_THRESHOLD).toBe(100)
    expect(isKeyboardOpen(0)).toBe(false)
    expect(isKeyboardOpen(100)).toBe(false)
    expect(isKeyboardOpen(101)).toBe(true)
    expect(isKeyboardOpen(Number.NaN)).toBe(false)
    expect(keyboardHeight({ layoutHeight: 700, viewportHeight: 852, offsetTop: 0 })).toBe(0)
  })
})
