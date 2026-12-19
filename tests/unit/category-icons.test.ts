// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import CategoryIcon from '../../src/components/CategoryIcon.vue'
import CategoryIconPicker from '../../src/components/CategoryIconPicker.vue'
import TransactionRow from '../../src/components/TransactionRow.vue'
import { categoryIconGroups } from '../../src/domain/category-icons'

it('五组 43 个按钮都有语义名称、独立 SVG 和相同的历史映射', async () => {
  const picker = mount(CategoryIconPicker, { props: { modelValue: '行' } })
  expect(picker.findAll('[role=group]')).toHaveLength(5)
  const buttons = picker.findAll('button')
  expect(buttons).toHaveLength(43)
  const shapes = new Set<string>()
  for (const group of categoryIconGroups)
    for (const option of group.icons) {
      const button = picker.get(`[aria-label="选择图标「${option.label}」"]`)
      const svg = button.get('.category-glyph svg')
      expect(svg.attributes('viewBox')).toBe('0 0 24 24')
      expect(svg.attributes('stroke-width')).toBe('1.8')
      expect(svg.text()).toBe('')
      expect(svg.find('path, circle, rect, line, polyline, ellipse').exists()).toBe(true)
      shapes.add(svg.element.innerHTML)
      const legacy = mount(CategoryIcon, { props: { icon: option.legacy } })
      expect(legacy.get('svg').element.innerHTML).toEqual(svg.element.innerHTML)
      legacy.unmount()
    }
  expect(shapes.size).toBe(43)
  expect(picker.get('[aria-pressed=true] .category-glyph').attributes('data-icon')).toBe('car-front')
  expect(picker.findAll('.check')).toHaveLength(1)
  await picker.get('[aria-label="选择图标「宠物」"]').trigger('click')
  expect(picker.emitted('update:modelValue')).toEqual([['paw-print']])
  await picker.setProps({ modelValue: '未知旧值' })
  expect(picker.find('[aria-pressed=true]').exists()).toBe(false)
  picker.unmount()
})

it('未知图标使用问号 SVG，不向 DOM 注入原值', () => {
  const icon = mount(CategoryIcon, { props: { icon: '<img>旧值' } })
  expect(icon.find('svg.lucide-circle-question-mark').exists()).toBe(true)
  expect(icon.text()).toBe('')
  expect(icon.find('img').exists()).toBe(false)
})

it('退款保留文字说明，图形为独立回转箭头', () => {
  const row = mount(TransactionRow, {
    props: { id: 'a', type: 'refund', name: '交通', note: '', amount: 100, icon: '行' },
  })
  expect(row.get('.cl-row-icon').text()).toBe('')
  expect(row.find('.cl-row-icon svg.lucide-undo-2').exists()).toBe(true)
  expect(row.get('button').attributes('aria-label')).toContain('退款')
})

it('选择器在窄屏保留触控下限，选中背景与描边跟随深浅主题', () => {
  const picker = readFileSync('src/components/CategoryIconPicker.vue', 'utf8')
  const tokens = readFileSync('src/styles/tokens.css', 'utf8')
  const dark = tokens.indexOf('@media (prefers-color-scheme: dark)')
  expect(picker).toContain('minmax(var(--cl-hit-min), 1fr)')
  expect(picker).toContain('min-block-size: var(--cl-hit-min)')
  expect(picker).toMatch(/button\[aria-pressed=['"]true['"]\]\s*\{[^}]*background:\s*var\(--cl-tab-active-bg\)/)
  for (const theme of [tokens.slice(0, dark), tokens.slice(dark)]) {
    expect(theme).toContain('--cl-tab-active-bg:')
    expect(theme).toContain('--cl-accent:')
  }
})
