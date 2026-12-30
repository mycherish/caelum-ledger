// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Phase 2「记一笔」视觉契约：守护紧凑金额区、彩色分类和表单、
 * 柔光保存 CTA 与原生金额输入外观；自定义数字键区及状态机已移除。
 * 行为断言在 record-sheet.test.ts，
 * 容器与触控安全断言继续由 record-modal.test.ts / shell-contract.test.ts 守。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const styleOf = (source: string) => source.slice(source.indexOf('<style'), source.lastIndexOf('</style>'))
const cssOf = (style: string) => style.replace(/\/\*[\s\S]*?\*\//g, '')
const fields = read('src/components/RecordFormFields.vue')
const fieldsStyle = styleOf(fields)
const record = read('src/components/RecordSheet.vue')
const recordStyle = styleOf(record)
const sheet = read('src/components/BottomSheet.vue')
const sheetStyle = styleOf(sheet)

function rule(css: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'))
  return match?.[1] ?? ''
}

describe('记账面板与彩色分类', () => {
  it('金额直接展示在面板上，使用主题文字色和错误色', () => {
    expect(rule(fieldsStyle, '.cl-amount-hero')).not.toContain('background')
    expect(rule(fieldsStyle, '.cl-amount-value')).toContain('color: var(--cl-text-1)')
    expect(rule(fieldsStyle, ".cl-amount-hero [role='alert']")).toContain('var(--cl-danger)')
  })
  it('收支切换与取消按钮共用一行，选中底色水平滑动', () => {
    expect(record).toContain('#center')
    expect(rule(recordStyle, '.cl-segment button')).toContain('min-height: var(--cl-hit-min)')
    expect(recordStyle).toContain('translateX(100%)')
  })
  it('选中分类保留图标颜色，并用外环与勾选标识', () => {
    expect(rule(fieldsStyle, '.cl-cat-tile--chosen .cl-cat-icon')).toContain('outline: 2px')
    expect(fields).toMatch(/cl-cat-check[^>]*aria-hidden="true"/)
    expect(read('src/components/CategoryIcon.vue')).toContain('--icon-tone')
  })
  it('分类展开按钮保留 44px 热区和无障碍状态', () => {
    expect(rule(fieldsStyle, '.cl-cat-toggle')).toContain('min-height: var(--cl-hit-min)')
    expect(fields).toContain(':aria-expanded="categoriesExpanded"')
    expect(fields).toContain('aria-controls="cl-cat-options"')
  })

  it('四个表单控件共用一张瓷白阴影卡，聚焦行有冰青底与内嵌强调线；原生 picker 覆层不变', () => {
    const card = rule(fieldsStyle, '.cl-field-card')
    expect(card).toContain('background: var(--cl-surface)')
    expect(card).toContain('border: 1px solid var(--cl-line)')
    expect(card).toContain('border-radius: var(--cl-radius-lg)')
    expect(card).toContain('box-shadow: var(--cl-shadow-card)')
    const focus = rule(fieldsStyle, '.cl-field-row:focus-within')
    expect(focus).toContain('background: var(--cl-accent-soft)')
    expect(focus).toContain('box-shadow: inset 3px 0 0 var(--cl-accent)')
    expect(rule(fieldsStyle, '.cl-field-row')).toContain('min-height: 50px')
    expect(rule(fieldsStyle, '.cl-field-control')).toContain('block-size: 50px')
    expect(rule(fieldsStyle, '.cl-field-input')).toContain('block-size: 50px')
    expect((fields.match(/class="cl-field-input(?:\s|")/g) || []).length).toBe(4)
    expect((fields.match(/class="cl-field-row"/g) || []).length).toBe(4)
    expect(rule(fieldsStyle, '.cl-field-input--date')).toContain('opacity: 0')
    expect(rule(fieldsStyle, '.cl-field-input--time')).toContain('opacity: 0')
  })

  it('项目推荐是紧贴输入行的单行横向胶囊：轻量背景、细边框、弱阴影，可横向滚动且不换行', () => {
    const suggestions = rule(fieldsStyle, '.cl-project-suggestions')
    expect(suggestions).toContain('display: flex')
    expect(suggestions).toContain('flex-wrap: nowrap')
    expect(suggestions).toContain('gap: 8px')
    expect(suggestions).toContain('overflow-x: auto')
    expect(suggestions).not.toContain('background:')
    expect(suggestions).not.toContain('border-block-start')
    const tag = rule(fieldsStyle, '.cl-project-tag')
    expect(tag).toContain('flex: 0 0 auto')
    expect(tag).toContain('min-height: 36px')
    expect(tag).toContain('white-space: nowrap')
    expect(tag).toContain('border: var(--cl-hairline) solid var(--cl-line)')
    expect(tag).toContain('background: var(--cl-fill-1)')
    expect(tag).toContain('box-shadow: var(--cl-shadow-1)')
    expect(fields).not.toContain('cl-suggestion-label')
    expect(fields).not.toContain('cl-suggestion-group')
  })
})

describe('Phase 2 记一笔 · 键盘托盘、保存 CTA 与安全区', () => {
  it('自定义数字键区已移除：金额是 Hero 内透明原生输入，保留字阶与空态视觉', () => {
    expect(record).not.toContain('<NumberPad')
    expect(record).not.toContain('cl-keypad')
    expect(fields).not.toContain('cl-keypad')
    expect(fields).toContain('class="cl-amount-input cl-money"')
    expect(fields).toContain('type="text"')
    expect(fields).toContain('inputmode="decimal"')
    expect(fields).toContain('autocomplete="off"')
    expect(rule(fieldsStyle, '.cl-amount-input-wrap')).toContain('position: relative')
    expect(rule(fieldsStyle, '.cl-amount-sizer')).toContain('visibility: hidden')
    expect(rule(fieldsStyle, '.cl-amount-input')).toContain('font: inherit')
    expect(rule(fieldsStyle, '.cl-amount-input')).toContain('background: transparent')
    expect(rule(fieldsStyle, '.cl-amount-input')).toContain('border: 0')
    expect(fieldsStyle).toContain('.cl-amount-input::placeholder')
    expect(fieldsStyle).not.toContain('.cl-amount-input:focus-visible')
  })

  it('金额聚焦只用字形颜色与原生光标：删除光晕装饰层，0 与所有金额均不绘制矩形轮廓', () => {
    const input = rule(fieldsStyle, '.cl-amount-input')
    expect(input).toContain('outline: none')
    expect(input).toContain('box-shadow: none')
    expect(input).toContain('border: 0')
    expect(input).toContain('background: transparent')
    expect(input).toContain('caret-color: var(--cl-accent)')
    expect(input).toContain('text-align: center')
    // Phase 2.1.3：真机 iPhone 上透明字芯 + text-shadow 的独立层仍被绘成矩形亮斑。
    // 不再用任何阴影/光晕/装饰副本；聚焦仅切换字形颜色，0 空态只提亮透明度。
    expect(fields).not.toContain('cl-amount-glow')
    expect(fieldsStyle).not.toContain('text-shadow')
    expect(fieldsStyle).not.toMatch(/\bfilter\s*:/)
    const focused = rule(fieldsStyle, '.cl-amount-value:focus-within')
    expect(focused).toContain('color: var(--cl-accent)')
    expect(focused).not.toMatch(/outline|border|box-shadow|background|text-shadow|filter|clip-path/)
    const focusedCurrency = rule(fieldsStyle, '.cl-amount-value:focus-within small')
    expect(focusedCurrency).toContain('color: inherit')
    expect(focusedCurrency).not.toMatch(/outline|border|box-shadow|background|text-shadow|filter|clip-path/)
    const emptyFocus = rule(fieldsStyle, '.cl-amount-value--empty:focus-within')
    expect(emptyFocus).toContain('opacity: 0.82')
    expect(emptyFocus).toContain('color: var(--cl-text-3)')
    expect(emptyFocus).not.toMatch(/outline|border|box-shadow|background|text-shadow|filter|clip-path/)
    expect(fieldsStyle).not.toContain('.cl-amount-value:focus-within .cl-amount-input')
    expect(fieldsStyle).not.toContain('.cl-amount-input:focus-visible')
  })

  it('金额输入使用原生 decimal 模式，不误用 tel/number，也不自绘或模拟键盘', () => {
    expect(fields).toContain('inputmode="decimal"')
    expect(fields).toContain('enterkeyhint="done"')
    expect((fields.match(/inputmode="/g) || []).length).toBe(1)
    expect(fields).not.toContain('inputmode="tel"')
    expect(fields).not.toContain('type="tel"')
    expect(fields).not.toContain('type="number"')
    expect(fields).not.toContain('autofocus')
    expect(record).not.toContain('autofocus')
    expect(record).not.toContain('setInterval')
  })

  it('键盘打开时收紧记账 Hero，减少可视高度被金额区占用', () => {
    const compactHero = rule(sheetStyle, '.cl-sheet--keyboard.cl-sheet--record .cl-amount-hero')
    expect(compactHero).toContain('gap: var(--cl-space-2)')
    expect(compactHero).toContain('padding: 0')
    expect(rule(recordStyle, '.cl-segment button')).toContain('min-height: var(--cl-hit-min)')
    expect(rule(sheetStyle, '.cl-sheet--keyboard.cl-sheet--record .cl-amount-value')).toContain(
      'font-size: clamp(40px, 12vw, 48px)',
    )
  })

  it('长金额 compact 字阶随窄屏收敛，金额块允许在 Hero 内收缩不被裁切', () => {
    expect(rule(fieldsStyle, '.cl-amount-block')).toContain('min-inline-size: 0')
    const compact = rule(fieldsStyle, '.cl-amount-value--compact')
    expect(compact).toContain('font-size: clamp(')
    expect(compact).toContain('var(--cl-fs-money-hero-compact)')
  })

  it('保存按钮是宽幅 17pt 柔拟物主 CTA，带顶部柔光与 54 高命中；禁用态仍由共享灰面规则接管', () => {
    const save = rule(recordStyle, '.cl-save-button')
    expect(save).toContain('width: 100%')
    expect(save).toContain('min-height: calc(var(--cl-button-height) + 2px)')
    expect(save).toContain('border-radius: var(--cl-radius-lg)')
    expect(save).toContain('font-size: var(--cl-fs-headline)')
    expect(save).toContain('box-shadow: var(--cl-button-shadow)')
    expect(recordStyle).toContain('.cl-save-button::after')
    expect(recordStyle).toContain(
      'background: linear-gradient(180deg, var(--cl-hero-sheen) 0%, transparent 100%)',
    )
    expect(recordStyle).toContain('.cl-save-button:disabled::after')
    expect(record).toContain('class="cl-button cl-button--primary cl-save-button"')
    expect(record).toContain(':disabled="!canSave || busy"')
  })

  it('RecordSheet 使用 record 容器 modifier，轻量入场动画，header/footer 固定与安全区公式不动', () => {
    expect(sheet).toContain('appearance?:')
    expect(sheet).toContain("'cl-sheet--record': props.appearance === 'record'")
    expect(record).toContain('appearance="record"')
    expect(sheetStyle).toContain('cl-record-enter 220ms')
    expect(sheetStyle).toContain('prefers-reduced-motion: no-preference')
    expect(sheetStyle).toMatch(
      /\.cl-sheet\s*\{[^}]*bottom:\s*calc\(var\(--cl-safe-bottom\)[^;]*--cl-sheet-kb/,
    )
    expect(sheetStyle).toMatch(/\.cl-sheet-foot\s*\{[^}]*flex:\s*none/)
    expect(sheetStyle).toMatch(/\.cl-sheet-head\s*\{[^}]*flex:\s*none/)
    expect(record).toContain(':keyboard-inset="keyboardInset"')
    expect(record).toContain(':keyboard-offset-top="keyboardOffsetTop"')
  })

  it('自定义数字键盘与可见性状态机已移除，原生视觉键盘 viewport inset 入口保留', () => {
    expect(record).not.toContain('NumberPad')
    expect(record).not.toContain('useRecordKeypadVisibility')
    expect(record).not.toContain('numberPadVisible')
    expect(record).not.toContain('applyAmountKey')
    expect(record).not.toContain('replaceAmount')
    expect(record).not.toContain('pressKey')
    expect(record).not.toContain('text-intent')
    expect(record).not.toContain('text-focus')
    expect(record).not.toContain('text-blur')
    expect(record).toContain('useVisualViewport')
    expect(record).toContain(':keyboard-inset="keyboardInset"')
    expect(record).toContain(':keyboard-offset-top="keyboardOffsetTop"')
    expect(cssOf(recordStyle)).not.toContain('backdrop-filter')
    expect(cssOf(fieldsStyle)).not.toContain('backdrop-filter')
  })

  it('金额/项目/备注均为原生输入：金额 decimal 键盘，文字输入不拦截 composition/keydown', () => {
    expect((fields.match(/type="text"/g) || []).length).toBe(3)
    expect((fields.match(/class="cl-field-input(?:"|\s)/g) || []).length).toBe(4)
    expect((fields.match(/aria-label="项目"/g) || []).length).toBe(1)
    expect((fields.match(/aria-label="备注"/g) || []).length).toBe(1)
    expect(fields).toContain('inputmode="decimal"')
    expect(fields).toContain('normalizeAmountInput')
    expect(fields).not.toContain('data-record-text-input')
    expect(fields).not.toContain("'text-intent'")
    expect(fields).not.toContain('text-focus')
    expect(fields).not.toContain('text-blur')
    expect(fields).not.toContain('compositionstart')
    expect(fields).not.toContain('@keydown')
    expect(fields).toContain('ref(localDate())')
    expect(fields).toContain('refreshDateBounds')
    expect(fields).toContain('@pointerdown="refreshDateBounds"')
    expect(fields).toContain(':min="refundMinDate"')
    expect(fields).toContain(':max="maxDate"')
  })
})
