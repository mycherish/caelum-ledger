import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * 应用外壳契约测试（Phase 1.4.2）。
 *
 * 这里守的是「肉眼和截图都很难自动发现」的硬约束：
 *   1. 样式层顺序与唯一事实来源（tokens 是唯一变量源，新层不得重复定义变量）；
 *   2. 玻璃白名单（只有 3 类元素允许 backdrop-filter，组件里一次都不许出现）；
 *   3. Sheet 不许模糊、遮罩只用 --cl-scrim；
 *   4. 触控 44pt / 安全区 / 暗色只走 tokens；
 *   5. 壳结构与 PWA 更新机制不被破坏。
 */
const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const styleBlocks = (source: string) =>
  [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n')
/** 注释里会写到「不许出现 backdrop-filter」这类字样，检查前先去掉块注释 */
const withoutBlockComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '')

const LAYERS = ['reset', 'typography', 'layout', 'components'] as const
const LAYER_FILES = LAYERS.map((name) => ({
  name: `src/styles/${name}.css`,
  css: stripComments(read(`src/styles/${name}.css`)),
}))

const COMPONENT_FILES = ['AppTopBar', 'MonthStepper', 'AppTabBar', 'BottomSheet', 'RecordSheet', 'RecordFormFields'].map((name) => ({
  name: `src/components/${name}.vue`,
  source: read(`src/components/${name}.vue`),
  style: styleBlocks(read(`src/components/${name}.vue`)),
}))

const APP_VUE = read('src/App.vue')
const APP_STYLE = styleBlocks(APP_VUE)
const COMPONENTS_CSS = stripComments(read('src/styles/components.css'))

describe('样式层与 tokens', () => {
  it('base.css 的加载顺序是 tokens → reset → typography → layout → components → 旧规则', () => {
    const base = read('src/styles/base.css')
    const order = ['tokens', ...LAYERS].map((name) => base.indexOf(`./${name}.css`))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // 旧 base.css 的单行规则必须在所有 @import 之后（否则旧规则会盖掉新层）
    expect(base.indexOf(':root{font-family')).toBeGreaterThan(order[order.length - 1])
  })

  it('新样式层与组件样式只用 token 取色，没有硬编码颜色', () => {
    const risky = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i
    for (const layer of LAYER_FILES) expect(risky.test(layer.css), layer.name).toBe(false)
    for (const component of COMPONENT_FILES) expect(risky.test(component.style), component.name).toBe(false)
    expect(risky.test(APP_STYLE)).toBe(false)
  })

  it('新文件不重复定义 --cl-* 变量（tokens.css 是唯一来源）', () => {
    const definition = /--cl-[a-z0-9-]+\s*:/
    for (const layer of LAYER_FILES) expect(definition.test(layer.css), layer.name).toBe(false)
    for (const component of COMPONENT_FILES) expect(definition.test(component.style), component.name).toBe(false)
    expect(definition.test(APP_STYLE)).toBe(false)
  })

  it('新文件不写第二套深色模式、不用 !important', () => {
    for (const layer of LAYER_FILES) {
      expect(layer.css.includes('prefers-color-scheme'), layer.name).toBe(false)
      expect(layer.css.includes('!important'), layer.name).toBe(false)
    }
    for (const component of COMPONENT_FILES) {
      expect(component.source.includes('prefers-color-scheme'), component.name).toBe(false)
      expect(component.source.includes('!important'), component.name).toBe(false)
    }
    expect(APP_VUE.includes('prefers-color-scheme')).toBe(false)
    expect(APP_VUE.includes('!important')).toBe(false)
  })
})

describe('玻璃材质白名单', () => {
  it('backdrop-filter 只出现在 components.css 的 .cl-glass-* 规则里', () => {
    const ruleBlocks = [...COMPONENTS_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
      selector: match[1].trim(),
      body: match[2],
    }))
    const glassRules = ruleBlocks.filter((rule) => rule.body.includes('backdrop-filter'))
    expect(glassRules.length).toBeGreaterThan(0)
    for (const rule of glassRules) expect(rule.selector).toContain('cl-glass-')
  })

  it('其它新样式层与所有新组件都没有 backdrop-filter / filter', () => {
    for (const layer of LAYER_FILES.filter((item) => item.name !== 'src/styles/components.css')) {
      expect(layer.css.includes('backdrop-filter'), layer.name).toBe(false)
      expect(/\bfilter\s*:/.test(layer.css), layer.name).toBe(false)
    }
    for (const component of COMPONENT_FILES) {
      const code = withoutBlockComments(component.source)
      expect(code.includes('backdrop-filter'), component.name).toBe(false)
      expect(/\bfilter\s*:/.test(withoutBlockComments(component.style)), component.name).toBe(false)
    }
    expect(APP_VUE.includes('backdrop-filter')).toBe(false)
  })
})

describe('BottomSheet 材质与无障碍契约', () => {
  const sheet = COMPONENT_FILES.find((item) => item.name === 'src/components/BottomSheet.vue')!

  it('遮罩只用 --cl-scrim 压暗，不模糊；面板不玻璃化', () => {
    expect(sheet.style).toContain('::backdrop')
    expect(sheet.style).toMatch(/::backdrop\s*\{[^}]*--cl-scrim/)
    expect(sheet.style.includes('blur(')).toBe(false)
    expect(sheet.style.includes('cl-glass-')).toBe(false)
  })

  it('用原生 dialog 提供焦点陷阱 / Esc / modal 语义', () => {
    expect(sheet.source).toContain('showModal')
    expect(sheet.source).toContain("aria-modal=\"true\"")
    expect(sheet.source).toContain('aria-labelledby')
    expect(sheet.source).toContain("@cancel=\"onCancel\"")
    expect(sheet.source).toContain('dialog.close()')
  })

  it('打开时锁背景滚动、关闭后恢复焦点', () => {
    expect(sheet.source).toContain('cl-sheet-open')
    expect(sheet.source).toContain('restoreFocus')
    expect(sheet.source).toContain('restoreFocus.focus()')
  })

  it('Modal 形态：Teleport 到 body、无抓手拖拽、header/footer 固定、body 独立滚动', () => {
    expect(sheet.source).toContain('Teleport to="body"')
    expect(sheet.source).not.toContain('cl-sheet-grab')
    expect(sheet.source).not.toContain('onDragStart')
    expect(sheet.style).toMatch(/\.cl-sheet-body\s*\{[^}]*overflow-y:\s*auto/)
    expect(sheet.style).toMatch(/\.cl-sheet-head\s*\{[^}]*flex:\s*none/)
    expect(sheet.style).toMatch(/\.cl-sheet-foot\s*\{[^}]*flex:\s*none/)
    expect(sheet.style).not.toContain('will-change')
  })
})

describe('触控尺寸、安全区与壳结构', () => {
  it('交互组件都引用 44pt / 组件尺寸 / 安全区 token', () => {
    const byName = (name: string) => COMPONENT_FILES.find((item) => item.name === `src/components/${name}.vue`)!

    expect(byName('AppTopBar').style).toContain('var(--cl-nav-height)')
    // 顶栏上沿由 --cl-topbar-inset 单点定义（max(安全区, 4px)），不再直接叠 safe-top
    expect(byName('AppTopBar').style).toContain('var(--cl-topbar-inset)')
    expect(byName('AppTabBar').style).toContain('var(--cl-hit-min)')
    expect(byName('AppTabBar').style).toContain('var(--cl-tabbar-height)')
    expect(byName('AppTabBar').style).toContain('var(--cl-fab-size)')
    expect(byName('AppTabBar').style).toContain('var(--cl-safe-bottom)')
    expect(byName('MonthStepper').style).toContain('var(--cl-hit-min)')
    expect(byName('BottomSheet').style).toContain('var(--cl-hit-min)')
    expect(byName('BottomSheet').style).toContain('var(--cl-safe-bottom)')
    expect(byName('BottomSheet').style).toContain('var(--cl-safe-top)')
  })

  it('壳：100dvh 定高 + 单一滚动容器 + 底部预留不再硬编码 100px', () => {
    const layout = LAYER_FILES.find((item) => item.name === 'src/styles/layout.css')!.css
    expect(layout).toMatch(/\.cl-app\s*\{[^}]*height:\s*100dvh/)
    expect(layout).toMatch(/\.cl-app\s*\{[^}]*overflow:\s*hidden/)
    expect(layout).toMatch(/\.cl-scroll\s*\{[^}]*overflow-y:\s*auto/)
    // 聚焦/scrollIntoView 同样要绕过悬浮顶栏与 TabBar，不能只靠页面两端 padding。
    expect(layout).toMatch(/\.cl-scroll\s*\{[^}]*scroll-padding-block-start:\s*calc\(var\(--cl-topbar-inset\) \+ var\(--cl-nav-height\) \+ var\(--cl-topbar-gap\)\)/)
    expect(layout).toMatch(/\.cl-scroll\s*\{[^}]*scroll-padding-block-end:\s*calc\(var\(--cl-tabbar-height\) \+ var\(--cl-tabbar-inset\) \+ var\(--cl-safe-bottom\) \+ var\(--cl-space-3\)\)/)
    // 内容上下预留必须是公式（随安全区变化），不是硬编码的 115/124
    // 上预留与悬浮顶栏共用 --cl-topbar-inset，避免安全区被两处重复叠加
    expect(layout).toContain('calc(var(--cl-topbar-inset) + var(--cl-nav-height) + var(--cl-topbar-gap))')
    expect(layout).toContain('calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom) + var(--cl-space-3))')
    expect(layout).toContain('var(--cl-safe-left)')
    // 旧 base.css 的 body{min-height:100vh} 必须被壳覆盖
    expect(layout).toContain('html body { min-height: 0; }')
  })

  it('壳不依赖旧类名（.app-shell / .tabbar / .topbar），避免新旧两套同时生效', () => {
    expect(APP_VUE.includes('app-shell')).toBe(false)
    expect(APP_VUE.includes('class="tabbar"')).toBe(false)
    expect(APP_VUE.includes('class="topbar"')).toBe(false)
  })

  it('不依赖 iOS 不支持的 API（振动 / UA 嗅探 / Background Sync）', () => {
    const all = [...COMPONENT_FILES.map((item) => item.source), APP_VUE].join('\n')
    expect(all.includes('navigator.vibrate')).toBe(false)
    expect(all.includes('userAgent')).toBe(false)
  })
})

describe('1.4.3a 真机优化契约（顶部安全区 / TabBar 选中态）', () => {
  const topbar = COMPONENT_FILES.find((item) => item.name === 'src/components/AppTopBar.vue')!
  const tabbar = COMPONENT_FILES.find((item) => item.name === 'src/components/AppTabBar.vue')!
  const tokens = read('src/styles/tokens.css')
  const layout = LAYER_FILES.find((item) => item.name === 'src/styles/layout.css')!.css

  it('顶部安全区只声明一次：顶栏与内容共用 --cl-topbar-inset，浏览器模式保留 4px 呼吸', () => {
    // 上沿 = max(安全区, 4px)：浏览器模式 safe-area 为 0 时仍有 4px，独立模式贴安全区
    expect(tokens).toMatch(/--cl-topbar-inset:\s*max\(var\(--cl-safe-top\),\s*var\(--cl-space-1\)\)/)
    expect(tokens).toMatch(/--cl-topbar-gap:/)
    expect(topbar.style).toMatch(/\.cl-topbar\s*\{[^}]*top:\s*var\(--cl-topbar-inset\)/)
    expect(layout).toMatch(/\.cl-page\s*\{[^}]*padding-block:\s*calc\(var\(--cl-topbar-inset\) \+ var\(--cl-nav-height\) \+ var\(--cl-topbar-gap\)\)/)
    // 不允许用负 margin 或写死设备高度掩盖安全区
    expect(/margin-top:\s*-/.test([topbar.style, layout].join('\n'))).toBe(false)
    expect(/padding-top:\s*\d{2,3}px/.test(layout)).toBe(false)
  })

  it('TabBar 选中态有背景形状差异（不只靠颜色），浅/深各一套 token，且不动 FAB 与触控尺寸', () => {
    // 浅色 / 深色各一套选中底色与描边（深色由 media 覆盖，不写第二套主题）
    expect(tokens).toMatch(/--cl-tab-active-bg:\s*var\(--cl-ice-100\)/)
    expect(tokens).toMatch(/--cl-tab-active-bg:\s*var\(--cl-ice-800\)/)
    expect(tokens).toMatch(/--cl-tab-active-border:/)
    // 背景由 ::before 绘制：圆角块 + 品牌绿图标/文字 + 更高字重
    expect(tabbar.style).toMatch(/\.cl-tab::before\s*\{[^}]*background:\s*var\(--cl-tab-active-bg\)/)
    expect(tabbar.style).toMatch(/\.cl-tab::before\s*\{[^}]*border-radius:\s*var\(--cl-radius-md\)/)
    expect(tabbar.style).toMatch(/\.cl-tab--active::before\s*\{[^}]*opacity:\s*1/)
    expect(tabbar.style).toMatch(/\.cl-tab\s*\{[^}]*color:\s*var\(--cl-text-4\)/)
    expect(tabbar.style).toMatch(/\.cl-tab--active\s*\{[^}]*color:\s*var\(--cl-accent\)/)
    expect(tabbar.style).toMatch(/\.cl-tab--active\s*\{[^}]*font-weight:\s*var\(--cl-weight-semibold\)/)
    // 动效走 token：减少动态效果时 --cl-dur-state 归零
    expect(tabbar.style).toMatch(/transition:[^;]*var\(--cl-dur-state\)/)
    // FAB 尺寸、TabBar 高度、底部安全区、44pt 命中区都不许被这次改动影响
    expect(tabbar.style).toContain('var(--cl-fab-size)')
    expect(tabbar.style).toContain('var(--cl-hit-min)')
    expect(tabbar.style).toContain('height: var(--cl-tabbar-height)')
    expect(tabbar.style).toContain('bottom: calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom))')
  })
})

describe('不破坏既有行为', () => {
  it('PWA 更新机制保持 useRegisterSW + prompt 模式', () => {
    expect(APP_VUE).toContain('useRegisterSW')
    expect(APP_VUE).toContain('updateServiceWorker(true)')
  })

  it('路由：/record 是 / 的 overlay 子路由，其余路径不变，旧扁平路由已删除', () => {
    const main = read('src/main.ts')
    expect(main).toContain("path: '/',")
    expect(main).toContain("path: 'record'")
    expect(main).toContain('meta: { overlay: true }')
    expect(main).toContain("path: '/statistics'")
    expect(main).toContain("path: '/settings'")
    expect(main).not.toContain("path: '/record'")
  })

  it('壳用 route.meta.overlay 判定 overlay，三处 v-if 隐藏顶栏与 TabBar', () => {
    expect(APP_VUE).toContain('Boolean(route.meta.overlay)')
    expect(APP_VUE).not.toContain("route.path === '/record'")
    const hideCount = (APP_VUE.match(/v-if="!isBare"/g) || []).length
    expect(hideCount).toBeGreaterThanOrEqual(3)
  })

  it('记账 Sheet 契约：同源表单 / 复用领域逻辑 / 删除确认不再用 window.confirm', () => {
    const sheet = read('src/components/RecordSheet.vue')
    const row = read('src/components/TransactionRow.vue')
    const ledger = read('src/views/LedgerView.vue')
    expect(sheet).toContain('BottomSheet')
    expect(sheet).toContain("mode = ref<SheetMode>('edit')")
    expect(sheet).toContain("mode.value = 'delete-confirm'")
    expect(sheet).toContain('saveRecord')
    expect(sheet).toContain('deleteRecord')
    expect(sheet).toContain('parseYuan')
    expect(sheet).not.toContain('NumberPad')
    expect(sheet).toContain(':keyboard-inset="keyboardInset"')
    expect(sheet).toContain("query: { saved: '1' }")
    for (const file of [sheet, row, ledger]) {
      expect(file).not.toMatch(/window\.confirm/)
      expect(file).not.toContain('confirm(')
    }
    // 列表行已无删除入口
    expect(row).not.toContain('cl-row-delete')
    expect(ledger).not.toContain('@delete=')
  })

  it('账本页把顶栏月份接入了壳（provide/inject 而不是全局 store）', () => {
    const ledger = read('src/views/LedgerView.vue')
    expect(ledger).toContain('useHeaderMonth')
    expect(APP_VUE).toContain('provideHeaderMonth')
  })
})
