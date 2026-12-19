// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SettingsView from '../../src/views/SettingsView.vue'
import { db, initializeDatabase } from '../../src/repositories/db'
import { createBackup, restoreBackup } from '../../src/services/backup'

let view: VueWrapper
beforeEach(async () => {
  await db.open()
  await initializeDatabase()
  const base = { note: '测试', createdAt: 1, updatedAt: 2 }
  await db.transactions.put({
    ...base,
    id: 't',
    amount: 500,
    type: 'expense',
    categoryId: 'expense-0',
    date: '2024-01-01',
  })
  await db.refunds.put({ ...base, id: 'r', transactionId: 't', amount: 200, date: '2024-02-01' })
  await db.settings.bulkPut(
    [false, 'light', 0, null, { dark: false }, [1, null], { a: [{ b: { c: ['深'] } }] }].map((value, i) => ({
      key: String(i),
      value,
      updatedAt: 3,
    })),
  )
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/settings', '/import'].map((path) => ({ path, component: SettingsView })),
  })
  await router.push('/settings')
  view = mount(SettingsView, { global: { plugins: [router], stubs: { teleport: true, BirthdayVideoManager: true } } })
})
afterEach(async () => {
  view.unmount()
  vi.restoreAllMocks()
  await db.delete()
})
async function preview() {
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await view
    .findAll('button')
    .find((b) => b.text().includes('备份账本'))!
    .trigger('click')
  await vi.waitFor(() => expect(url).toHaveBeenCalled())
  const blob = url.mock.calls[0][0] as Blob
  const input = view.get('input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File([await blob.text()], 'test.json')] })
  await input.trigger('change')
  await vi.waitFor(() => expect(view.find('.dialog-button-danger').exists()).toBe(true))
}
async function snapshot() {
  const { exportedAt: _, ...data } = await createBackup()
  return data
}
it('设置页导出后读取文件并覆盖恢复四表及七类设置', async () => {
  const before = await snapshot()
  await preview()
  await db.settings.clear()
  await db.refunds.clear()
  await db.transactions.clear()
  await db.categories.clear()
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('恢复成功'))
  expect(await snapshot()).toEqual(before)
})
it('设置页最后一表写失败回滚至确认前的原账本', async () => {
  await preview()
  await db.settings.put({ key: 'original', value: true, updatedAt: 5 })
  await db.transactions.update('t', { amount: 999 })
  await db.categories.update('expense-0', { icon: '食' })
  await db.refunds.update('r', { amount: 300 })
  const before = await snapshot()
  vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('failed'))
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('原账本已保留'))
  expect(await snapshot()).toEqual(before)
})
it('服务层也能直接恢复深层代理', async () => {
  const before = await snapshot()
  await restoreBackup(reactive(await createBackup()))
  expect(await snapshot()).toEqual(before)
})

it('恢复预览分别显示备份数、补齐数和 ID 冲突，确认后保留已有分类', async () => {
  await db.categories.delete('income-5')
  await db.categories.update('expense-12', { name: '旧用途', icon: '旧' })
  await preview()
  expect(view.get('.restore-counts').text()).toContain('备份分类18 个')
  expect(view.get('.restore-counts').text()).toContain('另补齐默认分类1 个')
  expect(view.get('.restore-dialog').text()).toContain('「人情往来」的默认 ID 已被占用')
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('另补齐 1 个默认分类'))
  expect(await db.categories.get('expense-12')).toMatchObject({ name: '旧用途', icon: '旧' })
  expect(await db.categories.get('income-5')).toMatchObject({ name: '礼金', icon: 'gift' })
})
