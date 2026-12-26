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

describe('首页收尾微调 · Hero 更紧凑但保留材质', () => {
  it('Hero 高度压缩来自留白与内间距，不靠裁剪、不改渐变光晕材质', () => {
    expect(hero).toMatch(/\.cl-hero\s*\{[^}]*padding:\s*18px/)
    expect(hero).toMatch(/\.cl-hero-amount\s*\{[^}]*margin:\s*var\(--cl-space-2\) 0 0/)
    expect(hero).toMatch(/\.cl-hero-refund\s*\{[^}]*margin:\s*6px 0 0/)
    expect(hero).toMatch(/\.cl-hero-chips\s*\{[^}]*margin:\s*var\(--cl-space-3\) 0 0/)
    expect(hero).toMatch(/\.cl-hero-chip\s*\{[^}]*padding:\s*3px var\(--cl-space-3\) 3px var\(--cl-space-4\)/)
    // 材质与层级不动
    expect(hero).toContain('var(--cl-hero-surface)')
    expect(hero).toContain('var(--cl-hero-glow-gold)')
    expect(hero).toContain('var(--cl-hero-glow-ice)')
    expect(hero).toContain('var(--cl-hero-orb-highlight)')
    expect(hero).toContain('var(--cl-hero-ring)')
    expect(hero).toContain('var(--cl-shadow-hero)')
    expect(hero).toContain('var(--cl-radius-xl)')
    expect(hero).toContain('overflow: hidden')
  })

  it('压缩后 Hero 与骨架仍共用响应式高度 token，且不再保留旧高度常量', () => {
    expect(hero).toMatch(/min-height:\s*var\(--cl-hero-min-height\)/)
    expect(tokens).not.toMatch(/--cl-hero-min-height:\s*238px/)
    expect(tokens).not.toMatch(/--cl-hero-min-height:\s*clamp\(252\.3px/)
    expect(tokens).toMatch(/--cl-hero-min-height:\s*clamp\(22[0-9](?:\.[0-9]+)?px/)
  })

  it('实际压缩幅度约 5%–10%，且 320/390/412/桌面宽度都落在区间内', () => {
    const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
    const pattern = /--cl-hero-min-height:\s*clamp\(([\d.]+)px,\s*calc\(([\d.]+)vw\s*\+\s*([\d.]+)px\),\s*([\d.]+)px\)/
    const base = tokens.match(pattern)?.[0]
    const wide = tokens.slice(tokens.indexOf('@media (min-width: 360px)')).match(pattern)?.[0]
    const heights = [base, wide].map((match) => {
      const numbers = (match?.match(/[\d.]+/g) ?? []).slice(-4).map(Number)
      return (width: number) => clamp(numbers[1] * width / 100 + numbers[2], numbers[0], numbers[3])
    })
    // 上一轮已验收的实高（px）；收尾微调后每一档应压缩约 5%–10%。
    const previous: Record<number, number> = { 320: 238, 360: 252.3, 375: 262.5, 390: 263, 412: 263, 430: 263, 720: 263, 1280: 263 }
    for (const [widthText, before] of Object.entries(previous)) {
      const width = Number(widthText)
      const after = (width < 360 ? heights[0] : heights[1])(width)
      const reduction = (before - after) / before
      expect(reduction, `${width}px 的压缩幅度`).toBeGreaterThanOrEqual(0.05)
      expect(reduction, `${width}px 的压缩幅度`).toBeLessThanOrEqual(0.10)
    }
  })
})

describe('首页收尾微调 · 筛选区更轻', () => {
  it('搜索与分类触发共用 44px 触控下限，字号不变仍单行', () => {
    expect(tokens).toMatch(/--cl-input-height:\s*44px/)
    expect(tokens).toMatch(/--cl-hit-min:\s*44px/)
    expect(ledger).toMatch(/\.ledger-search input, \.ledger-category-trigger\s*\{[^}]*min-height:\s*var\(--cl-input-height\)/)
    expect(ledger).toMatch(/\.ledger-search input, \.ledger-category-trigger\s*\{[^}]*font-size:\s*var\(--cl-fs-body\)/)
    expect(ledger).not.toContain('flex-wrap: wrap')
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
    expect(month).toMatch(/\.cl-month-arrow\s*\{[^}]*width:\s*var\(--cl-hit-min\)[^}]*height:\s*var\(--cl-hit-min\)/)
    expect(month).toMatch(/\.cl-month-label\s*\{[^}]*padding-inline:\s*2px/)
    expect(month).toMatch(/\.cl-month-label\s*\{[^}]*font-size:\s*var\(--cl-fs-subhead\)/)
  })

  it('底部悬浮导航与中心记账按钮保持原结构', () => {
    expect(tabbar).toContain('cl-tabbar cl-glass-nav')
    expect(tabbar).toContain('var(--cl-fab-size)')
    expect(tabbar).toContain('var(--cl-tabbar-height)')
    expect(tabbar).toContain('var(--cl-safe-bottom)')
  })
})
