import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Design Tokens 契约测试（Phase 1.4.1）
 *
 * tokens.css 是设计规范的唯一事实来源，组件不允许写死颜色/尺寸。
 * 这里守住四条硬约束：
 *   1. 规范要求的核心 token 必须存在；
 *   2. 深色主题只允许覆盖「浅色层已有」的 token（否则浅色会继承到错值）；
 *   3. 关键尺寸满足设计下限（正文 17px、触控 44px）；
 *   4. 玻璃降级链（@supports 回退 + 应用内「降低透明度」开关）必须存在。
 */
const CSS_URL = new URL('../../src/styles/tokens.css', import.meta.url)
const source = readFileSync(CSS_URL, 'utf8')

const DARK_QUERY = '@media (prefers-color-scheme: dark)'

// 注释替换为等长空白，保持字符索引不变，便于按位置判断声明属于浅色还是深色块。
const stripped = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => ' '.repeat(comment.length))

/** 找出每个 media 查询（含嵌套规则）在源码中的字符区间。 */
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
      const ch = css[end]
      if (ch === '{') depth += 1
      else if (ch === '}') {
        depth -= 1
        if (depth === 0) {
          end += 1
          break
        }
      }
    }
    ranges.push([at, end])
    from = end
  }
  return ranges
}

const darkRanges = mediaRanges(stripped, DARK_QUERY)
const inDark = (index: number) => darkRanges.some(([start, end]) => index >= start && index < end)

interface Declaration {
  name: string
  value: string
  index: number
  dark: boolean
}

const declarations: Declaration[] = []
const DECLARATION = /(--cl-[a-z0-9-]+)\s*:\s*([^;}]+)/g
for (let match = DECLARATION.exec(stripped); match; match = DECLARATION.exec(stripped)) {
  declarations.push({ name: match[1], value: match[2].trim(), index: match.index, dark: inDark(match.index) })
}

const lightNames = new Set(declarations.filter((item) => !item.dark).map((item) => item.name))
const darkNames = new Set(declarations.filter((item) => item.dark).map((item) => item.name))

/** 取浅色层第一处声明值（深色块可能覆盖，但浅色必须存在）。 */
function lightValue(name: string): string | undefined {
  return declarations.find((item) => item.name === name && !item.dark)?.value
}

function pxValue(name: string): number {
  const value = lightValue(name)
  const parsed = value?.match(/^(-?\d+(?:\.\d+)?)px$/)
  if (!parsed) throw new Error('token ' + name + ' 不是 px 值：' + String(value))
  return Number(parsed[1])
}

const REQUIRED_TOKENS = [
  // 背景与表面
  '--cl-bg', '--cl-bg-elevated', '--cl-surface', '--cl-fill-1', '--cl-fill-2', '--cl-line', '--cl-line-strong',
  // 文字
  '--cl-text-1', '--cl-text-2', '--cl-text-3', '--cl-text-4', '--cl-text-disabled',
  // 强调与语义
  '--cl-accent', '--cl-accent-fill', '--cl-on-accent', '--cl-accent-soft', '--cl-danger', '--cl-danger-soft',
  // 材质
  '--cl-material-green', '--cl-material-green-border', '--cl-glass-bg', '--cl-glass-border',
  '--cl-blur-float', '--cl-blur-nav', '--cl-scrim',
  // 字体
  '--cl-font-sans', '--cl-fs-body', '--cl-fs-large-title', '--cl-num-variant',
  // 间距、圆角、尺寸
  '--cl-space-4', '--cl-radius-lg', '--cl-radius-sheet', '--cl-hit-min', '--cl-nav-height',
  '--cl-tabbar-height', '--cl-key-height', '--cl-button-height', '--cl-hero-min-height',
  '--cl-page-gutter', '--cl-content-top', '--cl-content-bottom',
  // 安全区、动效、布局
  '--cl-safe-top', '--cl-safe-bottom', '--cl-dur-state', '--cl-ease-standard', '--cl-page-max',
]

describe('design tokens', () => {
  it('tokens.css 已入库且可被解析', () => {
    expect(source.length).toBeGreaterThan(2000)
    expect(declarations.length).toBeGreaterThan(80)
    expect(darkRanges.length).toBeGreaterThan(0)
  })

  it('核心 token 全部存在', () => {
    const missing = REQUIRED_TOKENS.filter((name) => !lightNames.has(name))
    expect(missing).toEqual([])
  })

  it('深色主题只覆盖浅色层已有的 token', () => {
    const darkOnly = [...darkNames].filter((name) => !lightNames.has(name))
    expect(darkOnly).toEqual([])
  })

  it('关键语义 token 在深色主题下都有独立取值', () => {
    const mustAdapt = [
      '--cl-bg', '--cl-surface', '--cl-line', '--cl-text-1', '--cl-text-4',
      '--cl-accent', '--cl-accent-fill', '--cl-on-accent', '--cl-danger',
      '--cl-material-green', '--cl-glass-bg', '--cl-scrim',
    ]
    const notAdapted = mustAdapt.filter((name) => !darkNames.has(name))
    expect(notAdapted).toEqual([])
  })

  it('尺寸满足设计下限：正文 17px、触控 44px、键帽与主按钮 ≥44px', () => {
    expect(pxValue('--cl-fs-body')).toBeGreaterThanOrEqual(17)
    expect(pxValue('--cl-hit-min')).toBeGreaterThanOrEqual(44)
    expect(pxValue('--cl-key-height')).toBeGreaterThanOrEqual(44)
    expect(pxValue('--cl-button-height')).toBeGreaterThanOrEqual(44)
    expect(pxValue('--cl-tabbar-height')).toBeGreaterThanOrEqual(44)
  })

  it('金额使用等宽数字', () => {
    expect(lightValue('--cl-num-variant')).toBe('tabular-nums')
  })

  it('安全区使用 env() 并带 fallback', () => {
    for (const name of ['--cl-safe-top', '--cl-safe-bottom', '--cl-safe-left', '--cl-safe-right']) {
      expect(lightValue(name)).toMatch(/^env\(safe-area-inset-.*,\s*0px\)$/)
    }
  })

  it('玻璃降级链完整：@supports 回退 + 应用内「降低透明度」开关', () => {
    expect(source).toContain('@supports not')
    expect(source).toContain('html.cl-solid-material')
    // 降低透明度开关必须在浅色与深色下都定义实色
    expect(source).toMatch(/html\.cl-solid-material\s*\{[^}]*--cl-glass-bg/)
  })

  it('token 层不写 !important', () => {
    expect(source.includes('!important')).toBe(false)
  })
})
