import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Phase 1 首页收尾微调契约：只锁视觉尺度与材质边界，不改业务口径。
 * 这些断言先于样式实现编写，防止后续维护把压缩后的密度又改回旧值。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const styleOf = (source: string) => source.slice(source.indexOf('<style'))
const tokens = read('src/styles/tokens.css')
const hero = styleOf(read('src/components/HeroCard.vue'))
const ledger = styleOf(read('src/views/LedgerView.vue'))
const row = styleOf(read('src/components/TransactionRow.vue'))
const brand = styleOf(read('src/components/AppTopBar.vue'))
const month = styleOf(read('src/components/MonthStepper.vue'))
const tabbar = read('src/components/AppTabBar.vue')

describe('首页首屏布局', () => {
  it('云山插画本地加载，摘要高度只在账本页收紧', () => {
    expect(hero).toContain('ledger-moon.svg')
    expect(hero).toContain('var(--cl-hero-surface)')
    expect(hero).toMatch(/min-height:\s*var\(--cl-hero-min-height\)/)
    expect(tokens).toMatch(/\.cl-app--ledger\s*\{[^}]*--cl-hero-min-height:\s*clamp\(124px, 35vw, 138px\)/)
  })

  it('搜索与分类触发共用 44px 触控下限，输入框沿用正文字号', () => {
    expect(tokens).toMatch(/--cl-hit-min:\s*44px/)
    expect(ledger).toMatch(
      /\.ledger-category-trigger,\s*\.ledger-search-toggle[^{]*\{[^}]*min-height:\s*var\(--cl-hit-min\)/,
    )
    expect(ledger).toMatch(/\.ledger-search input\s*\{[^}]*font-size:\s*var\(--cl-fs-body\)/)
  })
})

describe('首页收尾微调 · 交易分隔线', () => {
  it('保留 1px 发丝线与文字对齐，但右端留白并降低存在感', () => {
    const divider = (row.match(/\.cl-row-item:not\(:last-child\)::after\s*\{[^}]*\}/) || [''])[0]
    expect(divider).toContain('height: var(--cl-hairline)')
    expect(divider).toContain('background: var(--cl-line)')
    expect(divider).toContain('right: var(--cl-space-4)')
    expect(divider).toMatch(/opacity:\s*0\.68/)
    expect(divider).toContain('left: calc(var(--cl-space-4) + var(--cl-row-icon) + var(--cl-space-3))')
  })
})

describe('首页收尾微调 · 顶部品牌与月份比例', () => {
  it('品牌标记略放大、字标更清晰，保持 46px 胶囊高度', () => {
    expect(brand).toMatch(/\.cl-brand-pill\s*\{[^}]*height:\s*var\(--cl-nav-height\)/)
    expect(brand).toMatch(/\.cl-brand-pill\s*\{[^}]*gap:\s*9px/)
    expect(brand).toMatch(/\.cl-brand-pill\s*\{[^}]*padding:\s*0 var\(--cl-space-3\) 0 5px/)
    expect(brand).toMatch(/\.cl-brand-mark\s*\{[^}]*width:\s*34px[^}]*height:\s*34px/)
    expect(brand).toMatch(/\.cl-brand-mark\s*\{[^}]*font-size:\s*19px/)
    expect(brand).toMatch(/\.cl-brand-word\s*\{[^}]*font-size:\s*var\(--cl-fs-footnote\)/)
  })

  it('月份标签收紧左右留白，箭头仍保持 44px 触控命中', () => {
    expect(month).toMatch(/\.cl-month-pill\s*\{[^}]*height:\s*var\(--cl-nav-height\)/)
    expect(month).toMatch(
      /\.cl-month-arrow\s*\{[^}]*width:\s*var\(--cl-hit-min\)[^}]*height:\s*var\(--cl-hit-min\)/,
    )
    expect(month).toMatch(/\.cl-month-label\s*\{[^}]*padding-inline:\s*2px/)
    expect(month).toMatch(/\.cl-month-label\s*\{[^}]*font-size:\s*var\(--cl-fs-subhead\)/)
  })

  it('首页记账键位于对称网格中间，保留底部安全区', () => {
    expect(tabbar).toContain('cl-tabbar cl-glass-nav')
    expect(tabbar).toContain('.cl-app--ledger .cl-tabbar:has(.cl-fab)')
    expect(tabbar).toContain('grid-template-columns: repeat(2, 1fr) auto repeat(2, 1fr)')
    expect(tabbar).toMatch(/\.cl-app--ledger \.cl-fab\s*\{[^}]*grid-column: 3/)
    expect(tabbar).toContain('var(--cl-tabbar-height)')
    expect(tabbar).toContain('var(--cl-safe-bottom)')
  })
})
