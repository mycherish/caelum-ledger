import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const tokens = read('src/styles/tokens.css')
const base = read('src/styles/base.css')
const components = read('src/styles/components.css')
const hero = read('src/components/HeroCard.vue')
const loan = read('src/components/LoanSummaryCard.vue')

const withoutComments = (source: string) => source.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const stripped = tokens.replace(/\/\*[\s\S]*?\*\//g, (comment) => ' '.repeat(comment.length))
const DARK = '@media (prefers-color-scheme: dark)'

function mediaRanges(css: string, marker: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  let from = 0
  for (;;) {
    const at = css.indexOf(marker, from)
    if (at === -1) break
    const open = css.indexOf('{', at)
    if (open === -1) break
    let depth = 0
    let end = open
    for (; end < css.length; end += 1) {
      if (css[end] === '{') depth += 1
      else if (css[end] === '}') {
        depth -= 1
        if (depth === 0) { end += 1; break }
      }
    }
    ranges.push([at, end])
    from = end
  }
  return ranges
}

const darkRanges = mediaRanges(stripped, DARK)
const inDark = (index: number) => darkRanges.some(([start, end]) => index >= start && index < end)
const declarations: Array<{ name: string; value: string; dark: boolean }> = []
for (const match of stripped.matchAll(/(--cl-[a-z0-9-]+)\s*:\s*([^;}]+)/g)) {
  declarations.push({ name: match[1], value: match[2].trim(), dark: inDark(match.index ?? 0) })
}

function rawValue(name: string, dark: boolean): string {
  const candidates = declarations.filter((item) => item.name === name && (dark ? item.dark : !item.dark))
  const chosen = dark ? candidates.at(-1) : candidates[0]
  if (!chosen) throw new Error(`missing token ${name}`)
  return chosen.value
}

function color(name: string, dark: boolean, depth = 0): string {
  const value = rawValue(name, dark)
  const ref = value.match(/^var\((--cl-[a-z0-9-]+)\)$/)
  if (ref && depth < 10) return color(ref[1], dark, depth + 1)
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`not an opaque hex token: ${name}=${value}`)
  return value
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
  const linear = channels.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(a: string, b: string): number {
  const one = luminance(a)
  const two = luminance(b)
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
}

describe('Soft Sculpted 3.0 色彩与材质', () => {
  it('以午夜蓝、雾银灰、冰川青、香槟金、柔珊瑚与瓷白替换旧森林绿', () => {
    expect(rawValue('--cl-midnight-700', false)).toBe('#26364F')
    expect(rawValue('--cl-mist-100', false)).toBe('#E9EDF2')
    expect(rawValue('--cl-ice-500', false)).toBe('#75BDB0')
    expect(rawValue('--cl-champagne-500', false)).toBe('#E9B77E')
    expect(rawValue('--cl-coral-500', false)).toBe('#E58F91')
    expect(rawValue('--cl-porcelain', false)).toBe('#FFFFFF')
    expect(stripped).not.toMatch(/--cl-green-/)
    expect(stripped).not.toContain('森林绿')
  })

  it('浅色与深色的正文、弱文字、强调与状态色在预期表面上达到 WCAG AA', () => {
    for (const dark of [false, true]) {
      const bg = color('--cl-bg', dark)
      const surface = color('--cl-surface', dark)
      for (const name of ['--cl-text-1', '--cl-text-2', '--cl-text-3', '--cl-text-4', '--cl-accent', '--cl-danger', '--cl-warn']) {
        const ink = color(name, dark)
        expect(contrast(ink, bg), `${dark ? 'dark' : 'light'} ${name} on bg`).toBeGreaterThanOrEqual(4.5)
        expect(contrast(ink, surface), `${dark ? 'dark' : 'light'} ${name} on surface`).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrast(color('--cl-on-accent', dark), color('--cl-accent-fill', dark))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('显式声明 color-scheme，深色原生控件不再跳回浅色', () => {
    expect(stripped).toMatch(/color-scheme:\s*light/)
    expect(stripped).toMatch(/color-scheme:\s*dark/)
  })
})

describe('Soft Sculpted 3.0 表面与玻璃边界', () => {
  it('顶栏品牌与月份胶囊不再使用 Liquid Glass', () => {
    expect(read('src/components/AppTopBar.vue')).not.toContain('cl-glass-float')
    expect(read('src/components/MonthStepper.vue')).not.toContain('cl-glass-float')
    expect(components).not.toContain('.cl-glass-float')
  })

  it('底部导航、分类面板与 Toast 使用统一的玻璃承载类', () => {
    expect(read('src/components/AppTabBar.vue')).toContain('cl-glass-nav')
    expect(read('src/views/LedgerView.vue')).toContain('ledger-category-menu cl-glass-panel')
    expect(read('src/views/LedgerView.vue')).toContain('ledger-toast cl-glass-toast')
    expect(components).toContain('.cl-glass-panel')
    expect(components).toContain('.cl-glass-toast')
  })

  it('普通交易卡、Hero 与摘要卡不借用 backdrop-filter', () => {
    expect(withoutComments(hero)).not.toContain('backdrop-filter')
    expect(withoutComments(loan)).not.toContain('backdrop-filter')
    expect(components.match(/\.cl-card\s*\{[^}]*background:\s*var\(--cl-surface\)/)).not.toBeNull()
    expect(components).toMatch(/\.cl-card\s*\{[^}]*box-shadow:\s*var\(--cl-shadow-card\)/)
  })
})

describe('Soft Sculpted 3.0 回归防线', () => {
  it('Hero 与骨架共享高度 token，不再各写一套像素', () => {
    expect(hero).toMatch(/min-height:\s*var\(--cl-hero-min-height\)/)
    expect(components).toMatch(/\.cl-skeleton--hero\s*\{[^}]*min-height:\s*var\(--cl-hero-min-height\)/)
    expect(hero).not.toMatch(/min-height:\s*156px/)
    expect(components).not.toMatch(/\.cl-skeleton--hero\s*\{[^}]*min-height:\s*180px/)
  })

  it('Hero 为长金额声明紧凑字阶，主数字不会靠 overflow:hidden 掩盖溢出', () => {
    expect(hero).toContain('cl-hero-amount--long')
    expect(hero).toContain('cl-hero-amount--xlong')
    expect(hero).toMatch(/\.cl-hero-amount\s*\{[^}]*min-width:\s*0/)
    expect(hero).not.toMatch(/\.cl-hero-amount\s*\{[^}]*text-overflow:\s*ellipsis/)
  })

  it('320px 借贷摘要把金额下沉为独立一行，金额与箭头不共用挤压后的同一行', () => {
    expect(loan).toMatch(/@media \(max-width: 359px\)[\s\S]*grid-template-areas:\s*'icon copy arrow'\s+'[^']*amount amount'/)
    expect(loan).toMatch(/\.loan-summary-amount\s*\{[^}]*white-space:\s*nowrap/)
  })

  it('基础层不再把根背景写死为旧纸色与旧暗色', () => {
    expect(base).not.toContain('background:#f6f6f3')
    expect(base).not.toContain('background:#171916')
    expect(base).toContain('background: var(--cl-bg)')
  })

  it('PWA 主题色与 manifest 使用新色，base/scope/start_url 不变', () => {
    const html = read('index.html')
    const vite = read('vite.config.ts')
    expect(html).toMatch(/name="theme-color"[^>]*content="#E9EDF2"[^>]*media="\(prefers-color-scheme: light\)"/)
    expect(html).toMatch(/name="theme-color"[^>]*content="#0B1320"[^>]*media="\(prefers-color-scheme: dark\)"/)
    expect(vite).toContain("theme_color: '#26364F'")
    expect(vite).toContain("background_color: '#26364F'")
    expect(vite).toContain("const base = '/caelum-ledger/'")
    expect(vite).toContain("theme_color: '#26364F', background_color: '#26364F', display: 'standalone'")
  })
})
