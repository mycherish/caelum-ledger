// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SettingsView from '../../src/views/SettingsView.vue'
import LedgerView from '../../src/views/LedgerView.vue'
import RecordView from '../../src/views/RecordView.vue'
import StatisticsView from '../../src/views/StatisticsView.vue'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { localDate } from '../../src/domain/date'

let wrapper: VueWrapper
async function openManager() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/settings', component: SettingsView },
      {
        path: '/',
        component: LedgerView,
        children: [{ path: 'record', component: RecordView, meta: { overlay: true } }],
      },
      { path: '/statistics', component: StatisticsView },
      { path: '/import', component: { render: () => null } },
    ],
  })
  await router.push('/settings')
  wrapper = mount(RouterView, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { teleport: true, BirthdayVideoManager: true } },
  })
  await wrapper.get('[aria-haspopup="dialog"]').trigger('click')
  await vi.waitFor(() => expect(wrapper.find('.category-row').exists()).toBe(true))
  return router
}
const row = (name: string) =>
  wrapper.findAll('.category-row').find((button) => button.get('.row-name').text() === name)!
async function save() {
  await wrapper.get('#category-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.find('.notice-text').exists()).toBe(true))
}
beforeEach(async () => {
  await db.open()
  await db.categories.clear()
  await db.transactions.clear()
  await initializeDatabase()
})
afterEach(() => {
  wrapper?.unmount()
  vi.restoreAllMocks()
  db.close()
})

describe('设置中的分类管理', () => {
  it('移动端触控按钮提供分组、选中状态和即时预览，保存后可停用和恢复', async () => {
    await openManager()
    await wrapper.get('[aria-label="新增支出分类"]').trigger('click')
    await wrapper.get('#category-name').setValue('宠物用品')
    const icon = wrapper.get('[aria-label="家庭与健康"] [aria-label="选择图标「宠物」"]')
    await icon.trigger('click')
    expect(wrapper.get('[aria-label="选择图标「宠物」"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.findAll('.choices [aria-pressed="true"]')).toHaveLength(1)
    expect(wrapper.get('.preview').attributes('data-icon')).toBe('paw-print')
    await save()
    expect(row('宠物用品').get('.category-glyph').attributes('data-icon')).toBe('paw-print')
    await row('宠物用品').trigger('click')
    await wrapper.get('#category-name').setValue('宠物食品')
    await wrapper.get('#category-editor [role="switch"]').setValue(false)
    await save()
    expect(row('宠物食品').text()).toContain('已停用')
    await row('宠物食品').trigger('click')
    await wrapper.get('#category-editor [role="switch"]').setValue(true)
    await save()
    expect(row('宠物食品').find('.category-glyph svg.lucide-paw-print').exists()).toBe(true)
    expect(
      (await db.categories.where('type').equals('expense').toArray()).find((c) => c.name === '宠物食品')?.icon,
    ).toBe('paw-print')
    expect(row('宠物食品').text()).not.toContain('已停用')
    await wrapper.findAll('.switcher button')[1].trigger('click')
    await wrapper.get('[aria-label="新增收入分类"]').trigger('click')
    await wrapper.get('#category-name').setValue('宠物食品')
    await save()
    expect((await ledgerRepository.categories('income')).some((item) => item.name === '宠物食品')).toBe(true)
  })

  it('保存同名分类提示错误并保留输入，取消与路由返回均保护草稿', async () => {
    const router = await openManager()
    await wrapper.get('.add').trigger('click')
    await wrapper.get('#category-name').setValue('餐饮')
    await wrapper.get('#category-editor').trigger('submit')
    await vi.waitFor(() => expect(wrapper.get('.save-error').text()).toContain('同名'))
    expect((wrapper.get('#category-name').element as HTMLInputElement).value).toBe('餐饮')
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/settings')
    await wrapper.get('.confirm button').trigger('click')
    await wrapper.get('.cl-sheet-cancel').trigger('click')
    await wrapper.get('.abandon').trigger('click')
    expect(wrapper.findAll('.category-row')).toHaveLength(13)
    expect(await db.categories.count()).toBe(19)
  })

  it('默认分类只能更换图标，账本、分类筛选、统计和记账都显示新值', async () => {
    await db.categories.add({ id: '0000', name: '自定义', type: 'expense', icon: '旧', isActive: true, sortOrder: 12 })
    await ledgerRepository.save({
      id: 'demo',
      type: 'expense',
      categoryId: 'expense-0',
      amount: 100,
      date: localDate(),
      note: '',
      createdAt: 1,
      updatedAt: 1,
    })
    const router = await openManager()
    expect(row('自定义').get('.category-glyph').attributes('data-icon')).toBe('unknown')
    await row('餐饮').trigger('click')
    expect(wrapper.get('.choices [aria-pressed="true"]').attributes('aria-label')).toBe('选择图标「餐饮」')
    expect(wrapper.get('.preview svg.lucide-utensils').exists()).toBe(true)
    expect(wrapper.get('#category-name').attributes('readonly')).toBeDefined()
    expect(wrapper.find('#category-editor [role="switch"]').exists()).toBe(false)
    await wrapper.get('[aria-label="选择图标「食品」"]').trigger('click')
    await save()
    expect((await db.categories.get('expense-0'))?.icon).toBe('apple')
    await wrapper.get('.cl-sheet-cancel').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.switcher').exists()).toBe(false))
    await router.push('/')
    await vi.waitFor(() => expect(wrapper.get('.cl-row-icon svg.lucide-apple').exists()).toBe(true))
    await wrapper.get('.ledger-category-trigger').trigger('click')
    const option = wrapper.get('#ledger-category-option-expense-0')
    expect(option.get('.filter-icon svg.lucide-apple').exists()).toBe(true)
    await option.trigger('click')
    expect(wrapper.get('.ledger-category-trigger .filter-icon svg.lucide-apple').exists()).toBe(true)
    await router.push('/statistics')
    await vi.waitFor(() => expect(wrapper.get('.rank-category .category-glyph svg.lucide-apple').exists()).toBe(true))
    await router.push('/record')
    await vi.waitFor(() =>
      expect(wrapper.get('.cl-cat-tile--chosen .cl-cat-icon svg.lucide-apple').exists()).toBe(true),
    )
  })

  it('加载失败可重试，不从空列表盲目创建', async () => {
    vi.spyOn(ledgerRepository, 'categories').mockRejectedValueOnce(new Error('读取失败'))
    const promise = openManager()
    await vi.waitFor(() => expect(wrapper.get('.cl-inline-error').text()).toContain('重试'))
    expect(wrapper.find('.add').exists()).toBe(false)
    await wrapper.get('.cl-inline-error button').trigger('click')
    await promise
    await flushPromises()
    expect(row('餐饮').exists()).toBe(true)
  })
})

it('外部新增与启停同步，前台刷新保留本地草稿，保存后两项都在', async () => {
  await openManager()
  await wrapper.get('.add').trigger('click')
  await wrapper.get('#category-name').setValue('本地')
  const other = await ledgerRepository.saveCategory({
    type: 'expense',
    name: '外部',
    icon: 'paw-print',
    isActive: true,
  })
  window.dispatchEvent(new Event('pageshow'))
  await flushPromises()
  expect((wrapper.get('#category-name').element as HTMLInputElement).value).toBe('本地')
  await save()
  await vi.waitFor(() => expect(wrapper.findAll('.category-row')).toHaveLength(15))
  await ledgerRepository.saveCategory({ ...other, isActive: false }, other)
  await vi.waitFor(() => expect(row('外部').text()).toContain('已停用'))
})
it('并发图标修改拒绝旧快照，放弃后列表使用最新值', async () => {
  await openManager()
  await row('餐饮').trigger('click')
  await wrapper.get('[aria-label="选择图标「宠物」"]').trigger('click')
  await db.categories.update('expense-0', { icon: '食' })
  await wrapper.get('#category-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('.save-error').text()).toContain('变更'))
  expect(wrapper.get('.preview').attributes('data-icon')).toBe('paw-print')
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.abandon').trigger('click')
  await vi.waitFor(() => expect(row('餐饮').get('.category-glyph').attributes('data-icon')).toBe('apple'))
})

it('键盘取消聚焦继续编辑，Esc 返回输入框，放弃返回新增', async () => {
  await openManager()
  await wrapper.get('.add').trigger('click')
  const input = wrapper.get<HTMLInputElement>('#category-name')
  input.element.focus()
  await input.setValue('保留')
  await wrapper.get('dialog').trigger('cancel')
  await flushPromises()
  expect(wrapper.get('[role="alertdialog"]').attributes('aria-labelledby')).toBe('discard-title')
  expect(document.activeElement).toBe(wrapper.get('.confirm button').element)
  await wrapper.get('dialog').trigger('cancel')
  await flushPromises()
  expect(document.activeElement).toBe(wrapper.get('#category-name').element)
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.abandon').trigger('click')
  await flushPromises()
  expect(document.activeElement).toBe(wrapper.get('.add').element)
})
it('继续编辑回到图标，放弃回到原分类', async () => {
  await openManager()
  await row('餐饮').trigger('click')
  const icon = wrapper.get<HTMLButtonElement>('[aria-label="选择图标「食品」"]')
  icon.element.focus()
  await icon.trigger('click')
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.confirm button').trigger('click')
  await flushPromises()
  expect(document.activeElement).toBe(wrapper.get('[aria-label="选择图标「食品」"]').element)
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.abandon').trigger('click')
  await flushPromises()
  expect(document.activeElement).toBe(row('餐饮').element)
})

it('已提交的名称错误随修改重新校验，存储错误保留', async () => {
  await openManager()
  await wrapper.get('.add').trigger('click')
  const change = (value: string) => wrapper.get('#category-name').setValue(value)
  await change('餐饮')
  await wrapper.get('#category-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('.save-error').text()).toContain('同名'))
  await change(' ')
  expect(wrapper.get('.save-error').text()).toContain('1～12')
  await change('美食')
  expect(wrapper.find('.save-error').exists()).toBe(false)
  vi.spyOn(ledgerRepository, 'saveCategory').mockRejectedValueOnce(new Error('写入失败'))
  await wrapper.get('#category-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('.save-error').text()).toContain('写入失败'))
  await change('美食费用')
  expect(wrapper.get('.save-error').text()).toContain('写入失败')
})
it('过期编辑错误不因改名消失', async () => {
  const original = await ledgerRepository.saveCategory({
    type: 'expense',
    name: '外部',
    icon: 'paw-print',
    isActive: true,
  })
  await openManager()
  await row('外部').trigger('click')
  await db.categories.update(original.id, { icon: '食' })
  await wrapper.get('#category-name').setValue('本地')
  await wrapper.get('#category-editor').trigger('submit')
  await vi.waitFor(() => expect(wrapper.get('.save-error').text()).toContain('变更'))
  await wrapper.get('#category-name').setValue('又改名')
  expect(wrapper.get('.save-error').text()).toContain('变更')
})
it('列表降级显示，编辑时选择其他图标仍可查看完整历史值', async () => {
  await db.categories.update('expense-0', { icon: '旧图标-legacy' })
  await openManager()
  expect(row('餐饮').get('.category-glyph').attributes('data-icon')).toBe('unknown')
  await row('餐饮').trigger('click')
  await wrapper.get('[aria-label="选择图标「食品」"]').trigger('click')
  expect(wrapper.get('.legacy-icon').text()).toContain('旧图标-legacy')
})
it('操作区预览随最后一组选择更新，放弃后重置', async () => {
  await openManager()
  await wrapper.get('.add').trigger('click')
  await wrapper.get('[aria-label="选择图标「杂项」"]').trigger('click')
  expect(wrapper.get('.cl-sheet-foot .selected-icon').attributes('data-icon')).toBe('shapes')
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.abandon').trigger('click')
  await wrapper.get('.add').trigger('click')
  expect(wrapper.get('.cl-sheet-foot .selected-icon').attributes('data-icon')).toBe('ellipsis')
})

it('编辑旧图标只改名称时保留旧值，放弃选择也不改写，主动选中保存才写 ID', async () => {
  const old = { id: 'history', name: '旧分类', type: 'expense' as const, icon: '宠', sortOrder: 12, isActive: true }
  await db.categories.add(old)
  await openManager()
  await row('旧分类').trigger('click')
  expect(wrapper.get('.preview svg.lucide-paw-print').exists()).toBe(true)
  expect(wrapper.find('.legacy-icon').exists()).toBe(false)
  await wrapper.get('#category-name').setValue('养宠')
  await save()
  expect(await db.categories.get(old.id)).toEqual({ ...old, name: '养宠' })
  await row('养宠').trigger('click')
  await wrapper.get('[aria-label="选择图标「食品」"]').trigger('click')
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.get('.abandon').trigger('click')
  expect((await db.categories.get(old.id))?.icon).toBe('宠')
  await row('养宠').trigger('click')
  await wrapper.get('[aria-label="选择图标「宠物」"]').trigger('click')
  await save()
  expect(await db.categories.get(old.id)).toEqual({ ...old, name: '养宠', icon: 'paw-print' })
})

it('新增默认分类只能换图标，旧库中占用新 ID 的其他分类仍能编辑和恢复', async () => {
  await db.categories.update('income-5', { name: '原有收入', isActive: false })
  await openManager()
  await row('人情往来').trigger('click')
  expect(wrapper.get('#category-name').attributes('readonly')).toBeDefined()
  expect(wrapper.get('.preview').attributes('data-icon')).toBe('hand-heart')
  await wrapper.get('.cl-sheet-cancel').trigger('click')
  await wrapper.findAll('.switcher button')[1].trigger('click')
  expect(wrapper.text()).toContain('「礼金」的默认 ID 已被占用')
  await row('原有收入').trigger('click')
  await wrapper.get('#category-name').setValue('其他礼物')
  await wrapper.get('#category-editor [role="switch"]').setValue(true)
  await save()
  expect(await db.categories.get('income-5')).toMatchObject({ name: '其他礼物', isActive: true })
})

it('旧页面停用新增默认分类后，仅提供受控恢复，保存后名称和开关重新锁定', async () => {
  await db.categories.update('expense-12', { isActive: false })
  await openManager()
  await row('人情往来').trigger('click')
  expect(wrapper.get('#category-name').attributes('readonly')).toBeDefined()
  await wrapper.get('#category-editor [role="switch"]').setValue(true)
  await save()
  expect(await db.categories.get('expense-12')).toMatchObject({ isActive: true, defaultOrigin: 'v5' })
  await row('人情往来').trigger('click')
  expect(wrapper.find('#category-editor [role="switch"]').exists()).toBe(false)
  expect(wrapper.get('#category-name').attributes('readonly')).toBeDefined()
})

it('分类草稿收到其他页面变更时保留输入并提供重新加载选项', async () => {
  await openManager()
  await row('餐饮').trigger('click')
  await wrapper.get('[aria-label="选择图标「食品」"]').trigger('click')
  window.dispatchEvent(new StorageEvent('storage', {
    key: 'caelum-ledger-sync-event-v1',
    newValue: JSON.stringify({ kind: 'mutation', id: 'category-remote', source: 'remote-tab' }),
  }))
  await vi.waitFor(() => expect(wrapper.text()).toContain('其他页面已更新分类'))
  const continueButton = wrapper.findAll('button').find((item) => item.text() === '继续编辑')
  expect(continueButton).toBeDefined()
  await continueButton!.trigger('click')
  expect(wrapper.get('#category-editor').exists()).toBe(true)
  expect(wrapper.get('.preview').attributes('data-icon')).toBe('apple')
})
