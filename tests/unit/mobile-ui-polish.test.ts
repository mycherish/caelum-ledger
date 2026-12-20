// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
const styleOf = (source: string) => source.slice(source.indexOf('<style'))

describe('移动端 UI 精修契约', () => {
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
    expect(view).toContain('class="ledger-category-menu"')
    expect(view).toContain('role="listbox"')
    expect(view).toContain('role="group"')
    expect(view).toContain('class="ledger-category-check"')
    expect(view).toContain('class="ledger-category-option-label">全部分类</span>')
    expect(view).toContain('onDocumentPointerDown')
    expect(view).toContain('@focusout="onCategoryMenuFocusOut"')
    expect(view).toContain('filterLedgerTransactions(rows.value, query.value, categoryFilter.value)')
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*border:\s*var\(--cl-hairline\) solid var\(--cl-line-strong\)/)
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*border-radius:\s*var\(--cl-radius-md\)/)
    expect(style).toMatch(/\.ledger-category-menu\s*\{[^}]*background:\s*var\(--cl-bg-elevated\)/)
    expect(style).toMatch(/\.ledger-category-option--selected\s*\{[^}]*background:\s*var\(--cl-accent-soft\)/)
    expect(style).toMatch(/\.ledger-category-option\s*\{[^}]*min-block-size:\s*var\(--cl-hit-min\)/)
    expect(style).not.toContain('appearance: auto')
  });

  it('账本主卡在 320px 仍保留双胶囊，不因窄屏把主卡拉成长条', () => {
    const style = styleOf(read('src/components/HeroCard.vue'))
    expect(style).toMatch(/\.cl-hero-chips\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(style).not.toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(style).toMatch(/\.cl-hero-chip dd\s*\{[^}]*font-size:\s*clamp\(14px, 4\.4vw, var\(--cl-fs-money-m\)\)/);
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
})
