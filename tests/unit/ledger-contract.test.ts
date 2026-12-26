import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * 账本首页契约测试（Phase 1.4.3）。
 * 守的是「截图看不出来、但一改就违反设计/触控要求」的几条：
 *   1. 新组件只用 token，不写死颜色、不写第二套暗色、不写 !important；
 *   2. 主卡与列表都不允许模糊；
 *   3. 删除按钮命中区 ≥44×44（修复 1.4.3 前 11×21 的问题）；
 *   4. 旧账本样式已按引用关系清理，其它页面共用的规则保留。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const styleBlocks = (source: string) =>
  [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n')
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '')

const COMPONENTS = ['HeroCard', 'DayGroup', 'TransactionRow'].map((name) => {
  const source = read(`src/components/${name}.vue`)
  return { name, source, style: styleBlocks(source) }
})

const LEDGER_VIEW = read('src/views/LedgerView.vue')
const BASE_CSS = read('src/styles/base.css')
const COMPONENTS_CSS = withoutComments(read('src/styles/components.css'))

describe('账本组件只使用 token', () => {
  it('没有硬编码颜色 / !important / 第二套暗色媒体查询', () => {
    const riskyColor = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i
    for (const component of COMPONENTS) {
      expect(riskyColor.test(component.style), component.name).toBe(false)
      expect(component.style.includes('!important'), component.name).toBe(false)
      expect(component.source.includes('prefers-color-scheme'), component.name).toBe(false)
    }
    expect(riskyColor.test(styleBlocks(LEDGER_VIEW))).toBe(false)
  })

  it('不重复定义 --cl-* 变量（tokens.css 是唯一来源）', () => {
    for (const component of COMPONENTS) {
      expect(/--cl-[a-z0-9-]+\s*:/.test(component.style), component.name).toBe(false)
    }
    expect(/--cl-[a-z0-9-]+\s*:/.test(styleBlocks(LEDGER_VIEW))).toBe(false)
  })
})

describe('材质纪律', () => {
  it('主卡是午夜蓝柔拟物实色材质，禁止 backdrop-filter / filter', () => {
    const hero = COMPONENTS.find((component) => component.name === 'HeroCard')!
    expect(hero.style).toContain('var(--cl-hero-surface)')
    expect(hero.style).toContain('var(--cl-hero-border)')
    expect(hero.style.includes('backdrop-filter')).toBe(false)
    expect(/\bfilter\s*:/.test(hero.style)).toBe(false)
  })

  it('列表卡片是瓷白不透明表面 + 柔拟物阴影，同样没有模糊', () => {
    expect(COMPONENTS_CSS).toMatch(/\.cl-card\s*\{[^}]*background:\s*var\(--cl-surface\)/)
    expect(COMPONENTS_CSS).toMatch(/\.cl-card\s*\{[^}]*box-shadow:\s*var\(--cl-shadow-card\)/)
    const cardRule = (COMPONENTS_CSS.match(/\.cl-card\s*\{[^}]*\}/) || [''])[0]
    expect(cardRule.includes('backdrop-filter')).toBe(false)
  })
})

describe('触控与可读性', () => {
  it('行内不再有删除按钮，行高仍用 --cl-row-height', () => {
    const row = COMPONENTS.find((component) => component.name === 'TransactionRow')!
    expect(row.style).not.toContain('.cl-row-delete')
    expect(row.source).not.toContain('delete-button')
    expect(row.source).not.toContain("emit('delete'")
    expect(row.style).toMatch(/\.cl-row-main\s*\{[^}]*min-height:\s*var\(--cl-row-height\)/)
  })

  it('金额一律等宽数字，收入/支出用语义 token 着色', () => {
    const row = COMPONENTS.find((component) => component.name === 'TransactionRow')!
    const hero = COMPONENTS.find((component) => component.name === 'HeroCard')!
    expect(row.style).toContain('var(--cl-num-variant)')
    expect(row.style).toContain('var(--cl-amount-income)')
    expect(row.style).toContain('var(--cl-amount-expense)')
    expect(hero.style).toContain('var(--cl-num-variant)')
  })

  it('深色分割线走 --cl-line（不再用亮色硬编码）', () => {
    const row = COMPONENTS.find((component) => component.name === 'TransactionRow')!
    expect(row.style).toMatch(/\.cl-row-item:not\(:last-child\)::after\s*\{[^}]*background:\s*var\(--cl-line\)/)
  })
})

describe('页面结构与业务入口', () => {
  it('页面改用 HeroCard / DayGroup / TransactionRow，不再有旧类名标记', () => {
    expect(LEDGER_VIEW).toContain('HeroCard')
    expect(LEDGER_VIEW).toContain('DayGroup')
    expect(LEDGER_VIEW).toContain('TransactionRow')
    expect(LEDGER_VIEW).toContain('groupTransactionsByDay')
    for (const legacy of ['summary-card', 'transaction-row', 'delete-button', 'empty-state', 'floating-add', 'month-switch']) {
      expect(LEDGER_VIEW.includes(legacy), legacy).toBe(false)
    }
  })

  it('记账入口走 Sheet 路由；删除已迁到编辑态，账本页不再 confirm/remove', () => {
    expect(LEDGER_VIEW).toContain("path: '/record'")
    expect(LEDGER_VIEW).toContain('@edit="openEdit"')
    expect(LEDGER_VIEW).toContain('RouterView')
    expect(LEDGER_VIEW).not.toContain('confirm(')
    expect(LEDGER_VIEW).not.toContain('ledgerRepository.remove')
    expect(LEDGER_VIEW).not.toContain('@delete=')
  })

  it('月份仍由壳的月份上下文提供，并保留空态 CTA', () => {
    expect(LEDGER_VIEW).toContain('useHeaderMonth')
    expect(LEDGER_VIEW).toContain('记一笔')
    expect(LEDGER_VIEW).toContain('回到本月')
  })
})

describe('旧样式清理', () => {
  it('账本专属旧类已从 base.css 删除', () => {
    for (const selector of ['.summary-card', '.main-amount', '.summary-bottom', '.list-heading', '.day-group', '.day-heading', '.transaction-row', '.category-icon', '.transaction-info', '.transaction-amount', '.delete-button', '.empty-state', '.empty-symbol', '.floating-add']) {
      expect(BASE_CSS.includes(selector), selector).toBe(false)
    }
  })

  it('统计/设置仍依赖的共用规则没有被删', () => {
    for (const selector of ['.month-switch', '.month-label', '.heading-row', '.eyebrow', '.setting-row', '.settings-group', '.progress-track']) {
      expect(BASE_CSS.includes(selector), selector).toBe(true)
    }
  })

  it('记账已迁到 Modal + cl-* 组件，不再依赖旧记账结构类', () => {
    const formFields = read('src/components/RecordFormFields.vue')
    const recordView = read('src/views/RecordView.vue')
    expect(recordView).toContain('RecordSheet')
    expect(formFields).toContain('cl-cat-grid')
    expect(formFields).toContain('class="cl-amount-input cl-money"')
    expect(formFields).toContain('inputmode="decimal"')
    expect(formFields).toContain('normalizeAmountInput')
    expect(formFields).not.toContain('cl-keypad')
    for (const source of [formFields, recordView]) {
      for (const legacy of ['category-grid', 'number-pad', 'record-page', 'primary-button']) {
        expect(source, legacy).not.toContain(legacy)
      }
    }
  })
})
