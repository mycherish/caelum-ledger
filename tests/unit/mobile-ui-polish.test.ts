// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
const styleOf = (source: string) => source.slice(source.indexOf('<style'))

describe('移动端 UI 精修契约', () => {
  it('底部加号直接进入普通记账，不再显示记账类型二次选择', () => {
    const app = read('src/App.vue')
    expect(app).toMatch(/function openQuickAdd\(\) \{\s*if \(openRecordFromGesture\(\{\}\)\) return\s*void router\.push\('\/record'\)\s*\}/)
    expect(app).not.toContain("import QuickAddMenu")
    expect(app).not.toContain('quickAddOpen')
  })

  it('借贷入口保持紧凑横向结构并提供无待归还状态', () => {
    const view = read('src/components/LoanSummaryCard.vue')
    const style = styleOf(view)
    expect(view).toContain('暂无待收回')
    expect(view).toContain('class="loan-summary-icon"')
    expect(style).toMatch(/\.loan-summary-card\s*\{[^}]*min-height:\s*64px/)
    expect(style).toMatch(/\.loan-summary-card\s*\{[^}]*display:\s*grid/)
    expect(style).toMatch(/\.loan-summary-icon\s*\{[^}]*width:\s*40px[^}]*height:\s*40px/)
    expect(style).toMatch(/@media \(max-width: 359px\)[\s\S]*grid-template-areas:\s*'icon copy arrow'\s+'[^']*amount amount'/)
  })

  it('借出和归还表单使用至少 16px 的正文字号，避免 iOS 聚焦时放大页面', () => {
    const style = styleOf(read('src/views/LoansView.vue'))
    const fields = style.match(/\.loan-dialog input,\s*\.loan-dialog textarea\s*\{([^}]*)\}/)?.[1] ?? ''
    const bodySize = read('src/styles/tokens.css').match(/--cl-fs-body:\s*(\d+)px/)?.[1]
    expect(Number(bodySize)).toBeGreaterThanOrEqual(16)
    expect(fields).toContain('font-size: var(--cl-fs-body)')
    expect(fields.lastIndexOf('font-size:')).toBeGreaterThan(fields.lastIndexOf('font:'))
    expect(fields).toMatch(/min-width:\s*0;/)
  })

  it('账本搜索+自定义分类筛选在 320px 仍同一行，不再渲染原生 select 外观', () => {
    const view = read('src/views/LedgerView.vue')
    const style = styleOf(view)
    const filters = style.slice(style.indexOf('.ledger-filters'), style.indexOf('.ledger-search {'))
    expect(filters).not.toContain('flex-wrap')
    expect(style).toMatch(/\.ledger-search\s*\{[^}]*flex:\s*1 1 auto/);
    expect(style).toMatch(/\.ledger-category-filter\s*\{[^}]*flex:\s*0 0 clamp\(118px, 34%, 148px\)/);
    expect(style).toMatch(/\.ledger-search input, \.ledger-category-trigger\s*\{[^}]*font-size:\s*var\(--cl-fs-body\)/);
    expect(view).toContain('placeholder="搜索项目或备注"');
    expect(view).not.toMatch(/<(?:select|option|optgroup)\b/)
    expect(view).toContain('class="ledger-category-trigger"')
    expect(view).toContain('role="combobox"')
    expect(view).toContain('aria-haspopup="listbox"')
    expect(view).toContain('class="ledger-category-chevron"')
    expect(view).toContain('class="ledger-category-menu cl-glass-panel"')
    expect(view).toContain('role="listbox"')
    expect(view).toContain('role="group"')
    expect(view).toContain('class="ledger-category-check"')
    expect(view).toContain('class="ledger-category-option-label">全部分类</span>')
    expect(view).toContain('onDocumentPointerDown')
    expect(view).toContain('@focusout="onCategoryMenuFocusOut"')
    expect(view).toContain('filterLedgerTransactions(rows.value, query.value, categoryFilter.value)')
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*border:\s*var\(--cl-hairline\) solid var\(--cl-glass-border\)/)
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*border-radius:\s*var\(--cl-radius-lg\)/)
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*background:\s*var\(--cl-glass-bg\)/)
    expect(style).toMatch(/\.ledger-category-option--selected\s*\{[^}]*background:\s*var\(--cl-accent-soft\)/)
    expect(style).toMatch(/\.ledger-category-option\s*\{[^}]*min-block-size:\s*var\(--cl-hit-min\)/)
    expect(style).not.toContain('appearance: auto')
  });

  it('账本主卡在 320px 保留双列信息，不因窄屏把主卡拉成长条', () => {
    const style = styleOf(read('src/components/HeroCard.vue'))
    expect(style).toMatch(/\.cl-hero-chips\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(style).not.toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(style).toMatch(/\.cl-hero-chip \+ \.cl-hero-chip\s*\{[^}]*border-inline-start/);
    expect(style).not.toMatch(/\.cl-hero-chip\s*\{[^}]*border:/);
  });

  it('统计摘要共用一张令牌卡片，320px 拆为三行不截断金额；排行采用令牌间距与低饱和绿进度条', () => {
    const view = read('src/views/StatisticsView.vue')
    const style = styleOf(view)
    expect(view).toContain('class="cl-large-title"');
    expect(view.match(/class="stats-item"/g)).toHaveLength(3);
    expect(style).toMatch(/\.stats-summary\s*\{[^}]*background:\s*var\(--cl-surface\)/);
    expect(style).toMatch(/\.stats-summary > \.stats-item \+ \.stats-item\s*\{[^}]*border-inline-start:\s*var\(--cl-hairline\) solid var\(--cl-line\)/);
    expect(style).toMatch(/\.progress-track\s*\{[^}]*background:\s*var\(--cl-fill-1\)/);
    expect(style).toMatch(/\.progress-fill\s*\{[^}]*background:\s*var\(--cl-accent\)/);
    expect(style).toMatch(/@media \(max-width: 359px\)[\s\S]*\.stats-summary\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  });

  it('设置的数据操作行共用一张卡片，行间仅用令牌发丝线，旧 first-of-type 圆角被覆盖', () => {
    const view = read('src/views/SettingsView.vue')
    const style = styleOf(view)
    expect(view.match(/class="settings-card"/g)).toHaveLength(6);
    const categoryGroup = view.slice(view.indexOf('<h2>账本管理</h2>'), view.indexOf('<h2>功能管理</h2>'))
    expect(categoryGroup.match(/class="settings-card"/g)).toHaveLength(1)
    expect(categoryGroup).toContain('分类管理')
    const featureGroup = view.slice(view.indexOf('<h2>功能管理</h2>'), view.indexOf('<h2>数据管理</h2>'))
    expect(featureGroup.match(/class="settings-card"/g)).toHaveLength(1)
    expect(featureGroup).toContain('借贷管理')
    const dataGroup = view.slice(view.indexOf('<h2>数据管理</h2>'), view.indexOf('<h2>关于</h2>'))
    expect(dataGroup.match(/class="settings-card"/g)).toHaveLength(1)
    expect(dataGroup.match(/class="setting-row\b/g)).toHaveLength(5)
    for (const action of ['备份账本', '恢复账本', '导出 CSV', '导入 CSV']) expect(dataGroup).toContain(action);
    expect(style).toMatch(/\.settings-card\s*\{[^}]*background:\s*var\(--cl-surface\)/);
    expect(style).toMatch(/\.settings-card \.setting-row\s*\{[^}]*border:\s*0[^}]*border-radius:\s*0[^}]*background:\s*transparent/);
    expect(style).toMatch(/\.settings-card \.setting-row \+ \.setting-row\s*\{[^}]*border-block-start:\s*var\(--cl-hairline\) solid var\(--cl-line\)/);
    const cardStyle = style.slice(style.indexOf('.settings-page'), style.indexOf('.notice {'));
    expect(cardStyle).not.toContain('first-of-type');
    expect(cardStyle).not.toMatch(/#fff|#eeeee9|#f6f3|#eee\b/i);
  });

  it('借贷日期双列复用记账表单布局，借贷管理开关复用分类 Toggle 视觉规范', () => {
    const loansStyle = styleOf(read('src/views/LoansView.vue'));
    expect(loansStyle).toMatch(/\.loan-date-pair\s*\{[^}]*display:\s*grid/);
    expect(loansStyle).toMatch(/\.loan-date-pair\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
    expect(loansStyle).toMatch(/\.loan-date-control\s*\{[^}]*min-height:\s*var\(--cl-hit-min\)|min-height:\s*44px/);
    const category = read('src/components/CategoryManager.vue');
    const settings = read('src/views/SettingsView.vue');
    expect(category).toMatch(/class="[^"]*cl-toggle/);
    expect(settings).toMatch(/class="[^"]*cl-toggle/);
    const shared = read('src/styles/components.css');
    expect(shared).toMatch(/\.cl-toggle\s*\{[^}]*--track-width:\s*var\(--cl-space-9\)/);
    expect(shared).toMatch(/\.cl-toggle\s*\{[^}]*--thumb-size:\s*var\(--cl-space-6\)/);
    expect(shared).toMatch(/\.cl-toggle::before\s*\{[^}]*background-color:\s*var\(--cl-line-strong\)/);
    expect(shared).toMatch(/\.cl-toggle::before\s*\{[^}]*transition:\s*background-color var\(--cl-dur-state\) var\(--cl-ease-standard\)/);
    expect(shared).toMatch(/\.cl-toggle::after\s*\{[^}]*transition:\s*transform var\(--cl-dur-state\) var\(--cl-ease-standard\)/);
    expect(shared).toMatch(/\.cl-toggle:checked::before\s*\{[^}]*background-color:\s*var\(--cl-accent-fill\)/);
    expect(styleOf(category)).not.toMatch(/\.availability input::before/);
    expect(styleOf(settings)).not.toMatch(/\.feature-toggle\s*\{/);
  });
})
