// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import {
  playRecordSound,
  setSoundEnabled,
  unlockRecordAudio,
  warmRecordAudio,
} from '../../src/services/record-sound'

afterEach(() => {
  setSoundEnabled(false)
  vi.unstubAllGlobals()
  setSoundEnabled(true)
})

it('关闭音效后不预热或启动音频，偏好在本机保存', () => {
  const audio = vi.fn()
  vi.stubGlobal('AudioContext', audio)
  setSoundEnabled(false)
  warmRecordAudio()
  unlockRecordAudio()
  playRecordSound('save')
  expect(audio).not.toHaveBeenCalled()
  expect(localStorage.getItem('caelum.ui.record-sound')).toBe('off')
})

it('音频创建失败时不阻断记账', () => {
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        throw new Error('unavailable')
      }
    },
  )
  expect(() => {
    warmRecordAudio()
    unlockRecordAudio()
    playRecordSound('add')
  }).not.toThrow()
})
