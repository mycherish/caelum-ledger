// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Phase 2.1.3 手势唤起架构契约：
 * - App 常驻并持有 latent RecordSheet（金额表单提前挂载），FAB 在同一个 click 里同步 showModal+focus；
 * - LedgerView 的空态 CTA / 行编辑复用 App 的手势 opener；没有 App（独立挂载/深链）才退回路由；
 * - RecordView 继续承担 /record 的子路由离开守卫，但在手势 path 中只作 headless 守卫，不另起第二个 Sheet。
 */
const read = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8')
const app = read('src/App.vue')
const ledger = read('src/views/LedgerView.vue')
const recordView = read('src/views/RecordView.vue')
const recordSheet = read('src/components/RecordSheet.vue')
const bottomSheet = read('src/components/BottomSheet.vue')

describe('Phase 2.1.3 · 首页手势同步唤起记账键盘', () => {
  it('App 常驻预挂载 RecordSheet 并提供手势 opener；FAB 点击不再先异步路由挂载表单', () => {
    expect(app).toContain("import RecordSheet from './components/RecordSheet.vue'")
    expect(app).toContain('provide(RECORD_GESTURE_CONTEXT, recordGesture)')
    expect(app).toContain('ref="gestureSheet"')
    expect(app).toMatch(/<RecordSheet[\s\S]*?:latent="true"/)
    expect(app).toMatch(/function openQuickAdd\(\) \{[\s\S]*?openRecordFromGesture/)
    expect(app).toContain('function openRecordFromGesture')
    expect(app).toContain('.openFromGesture(')
    expect(app).toContain('void router.push({ path: \'/record\'')
  })

  it('LedgerView 的记一笔 CTA 与账单行编辑先走注入的手势 opener，路由 push 仅作兜底', () => {
    expect(ledger).toContain('RECORD_GESTURE_CONTEXT')
    expect(ledger).toMatch(/function goRecord\(\) \{[\s\S]*?recordGesture\?\.open\(/)
    expect(ledger).toMatch(/function openEdit\([^)]*\) \{[\s\S]*?recordGesture\?\.open\(/)
    expect(ledger).toContain("void router.push('/record')")
  })

  it('RecordView 仍挂路由离开守卫；手势 Sheet 活跃时不再渲染自己的 RecordSheet', () => {
    expect(recordView).toContain('RECORD_GESTURE_CONTEXT')
    expect(recordView).toContain('v-if="!gestureActive"')
    expect(recordView).toContain('gesture.sheet.value?.canLeaveRoute()')
    expect(recordView).toContain('onBeforeRouteLeave')
  })

  it('RecordSheet 暴露同步手势入口并支持 latent；BottomSheet 暴露同步 showModal 而不先抢 panel 焦点', () => {
    expect(recordSheet).toContain('latent?: boolean')
    expect(recordSheet).toContain('function openFromGesture')
    expect(recordSheet).toContain('defineExpose({')
    expect(recordSheet).toContain("emit('closed')")
    expect(bottomSheet).toContain('function openFromGesture')
    expect(bottomSheet).toContain('defineExpose({ focusStart, openFromGesture })')
  })
})
