import { ref } from 'vue'
type Sound = 'add' | 'save'
const preference = 'caelum.ui.record-sound'
function readEnabled() {
  try {
    return localStorage.getItem(preference) !== 'off'
  } catch {
    return true
  }
}
export const soundEnabled = ref(readEnabled())
let audio: AudioContext | undefined
export function setSoundEnabled(enabled: boolean) {
  soundEnabled.value = enabled
  try {
    localStorage.setItem(preference, enabled ? 'on' : 'off')
  } catch {
    /* 当前会话仍可使用 */
  }
  if (!enabled) {
    void audio?.close().catch(() => {})
    audio = undefined
  }
}
function context() {
  if (!audio || audio.state === 'closed') audio = new AudioContext({ latencyHint: 'interactive' })
  return audio
}
export function warmRecordAudio() {
  if (!soundEnabled.value || document.hidden || audio || typeof AudioContext === 'undefined') return
  try {
    const ctx = context()
    if (ctx.state === 'running') void ctx.suspend().catch(() => {})
  } catch {
    /* 在用户手势中重试 */
  }
}
// 必须在用户手势内激活。保存完成后只播放反馈，不阻塞写入和导航。
export function unlockRecordAudio() {
  if (!soundEnabled.value || typeof AudioContext === 'undefined') return
  try {
    const ctx = context()
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch {
    /* 无音频设备时仍允许记账 */
  }
}
export function playRecordSound(kind: Sound) {
  if (!soundEnabled.value || !audio) return
  try {
    synthesize(audio, kind)
  } catch {
    /* 声音失败不能影响账单 */
  }
}
function synthesize(ctx: AudioContext, kind: Sound) {
  const start = ctx.currentTime + 0.006
  const bus = ctx.createGain()
  bus.gain.value = 0.8
  bus.connect(ctx.destination)
  function tap(
    delay: number,
    frequency: number,
    end: number,
    amplitude: number,
    attack: number,
    decay: number,
  ) {
    const t = start + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.setValueAtTime(frequency, t)
    o.frequency.exponentialRampToValueAtTime(end, t + decay * 0.47)
    g.gain.setValueAtTime(0.00001, t)
    g.gain.exponentialRampToValueAtTime(amplitude, t + attack)
    g.gain.exponentialRampToValueAtTime(0.00001, t + decay)
    o.connect(g)
    g.connect(bus)
    o.start(t)
    o.stop(t + decay + 0.003)
    o.onended = () => {
      o.disconnect()
      g.disconnect()
    }
  }
  if (kind === 'add') {
    tap(0, 730, 335, 0.31, 0.0019, 0.084)
    tap(0.001, 431, 267, 0.14, 0.0028, 0.1)
    tap(0, 1550, 1250, 0.085, 0.0011, 0.038)
    tap(0.001, 2870, 2230, 0.034, 0.0014, 0.029)
  } else {
    for (const [delay, f, vol] of [
      [0, 694, 0.2],
      [0.074, 1046, 0.18],
    ] as const) {
      tap(delay, f * 1.02, f, vol, 0.0045, 0.184)
      tap(delay, f * 0.501, f * 0.5, vol * 0.32, 0.006, 0.146)
      tap(delay, f * 2.55, f * 2.52, vol * 0.16, 0.0025, 0.089)
      tap(delay, f * 3.83, f * 3.81, vol * 0.055, 0.002, 0.061)
    }
  }
}
