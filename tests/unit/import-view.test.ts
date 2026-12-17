// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ImportView from '../../src/views/ImportView.vue'
import { DEFAULT_CATEGORIES } from '../../src/domain/categories'

const repo = vi.hoisted(() => ({ list: vi.fn(), categories: vi.fn() }))
const commit = vi.hoisted(() => vi.fn())
vi.mock('../../src/repositories/ledger', () => ({ ledgerRepository: repo }))
vi.mock('../../src/services/csv-import', () => ({ commitCsvImport: commit }))

const Blank = { render: () => null }
async function mountImport() {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/import', component: Blank }, { path: '/', component: Blank }, { path: '/settings', component: Blank },
  ] })
  await router.push('/import'); await router.isReady()
  return mount(ImportView, { global: { plugins: [router] } })
}

async function chooseCsv(wrapper: ReturnType<typeof mount>, csv: string, name = 'sample.csv') {
  const file = new File([csv], name, { type: 'text/csv' })
  Object.defineProperty(file, 'text', { value: async () => csv })
  const input = wrapper.get('[data-testid="csv-file"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
  await flushPromises(); await nextTick(); await flushPromises()
}

function button(wrapper: ReturnType<typeof mount>, text: string) {
  const found = wrapper.findAll('button').find(item => item.text().trim() === text)
  if (!found) throw new Error('button not found: ' + text)
  return found
}

beforeEach(() => {
  repo.list.mockReset().mockResolvedValue([])
  repo.categories.mockReset().mockResolvedValue(DEFAULT_CATEGORIES.map(category => ({ ...category })))
  commit.mockReset()
})

describe('ImportView 流程', () => {
  it('选择 CSV 后自动识别字段，生成预览后确认才调用提交服务', async () => {
    const csv = [
      '项目,金额,类别,创建时间,备注,附件,父记录',
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
      'subway,15.00,交通,2026/11/15 11:00,,,',
    ].join('\n')
    const wrapper = await mountImport()
    await chooseCsv(wrapper, csv)

    expect(wrapper.text()).toContain('sample.csv')
    expect((wrapper.get('select[aria-label="金额列"]').element as HTMLSelectElement).value).toBe('1')
    expect((wrapper.get('select[aria-label="日期时间列"]').element as HTMLSelectElement).value).toBe('3')
    expect(wrapper.findAll('.import-map-row').length).toBeGreaterThan(2)
    expect(commit).not.toHaveBeenCalled()

    await button(wrapper, '生成导入预览').trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('预览与核对')
    expect(wrapper.text()).toContain('确认追加 2 笔账单')
    expect(wrapper.text()).toContain('¥27.50')
    expect(commit).not.toHaveBeenCalled()

    commit.mockResolvedValue({ importCount: 2, duplicateCount: 0, errorCount: 0, importAmountFen: 2750, dateRange: { from: '2026-11-11', to: '2026-11-15' } })
    await button(wrapper, '确认追加 2 笔账单').trigger('click')
    await flushPromises(); await nextTick()
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit.mock.calls[0][0]).toMatchObject({ defaultType: 'expense' })
    expect(wrapper.text()).toContain('导入完成')
    expect(wrapper.text()).toContain('本次导入')
  })

  it('格式错误或没有数据行时显示错误，不会进入预览', async () => {
    const wrapper = await mountImport()
    await chooseCsv(wrapper, '项目,金额\nCoffee,12.50\n', 'empty.csv')
    expect(wrapper.text()).toContain('请选择分类列')
    await chooseCsv(wrapper, '项目,金额\n"未闭合,1\n', 'broken.csv')
    expect(wrapper.text()).toContain('引号未闭合')
    expect(wrapper.find('.import-map').exists()).toBe(false)
  })
})
