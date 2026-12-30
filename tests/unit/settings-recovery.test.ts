// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SettingsView from '../../src/views/SettingsView.vue'
import { db, initializeDatabase } from '../../src/repositories/db'
import { createBackup } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'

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
async function preview(beforeRead?: () => Promise<void>) {
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await view
    .findAll('button')
    .find((b) => b.text().includes('备份账本'))!
    .trigger('click')
  await vi.waitFor(() => expect(url).toHaveBeenCalled())
  const blob = url.mock.calls[0][0] as Blob
  await beforeRead?.()
  const input = view.get('input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File([await blob.text()], 'test.json')] })
  await input.trigger('change')
  await vi.waitFor(() => expect(view.find('.dialog-button-danger').exists()).toBe(true))
}
async function changeAllTables() {
  await db.transactions.update('t', { note: '预览前的原单' })
  await db.refunds.update('r', { amount: 1 })
  await db.categories.update('expense-0', { icon: 'gift' })
  await db.settings.update('0', { value: '变更后的设置' })
}
async function snapshot() {
  const { exportedAt: _, ...data } = await createBackup()
  return data
}
it('设置页导出后读取文件并覆盖恢复四表及七类设置', async () => {
  const before = await snapshot()
  await preview(changeAllTables)
  expect(await snapshot()).not.toEqual(before)
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('恢复成功'))
  expect(await snapshot()).toEqual(before)
})
it('恢复预览使用原生对话框，取消不会修改数据', async () => {
  const before = await snapshot()
  await preview()
  const dialog = view.get('dialog[open]')
  await dialog.get('.cl-sheet-cancel').trigger('click')
  expect(view.find('.restore-dialog').exists()).toBe(false)
  expect(await snapshot()).toEqual(before)
})
it('设置页最后一表写失败回滚至确认前的原账本', async () => {
  await preview(changeAllTables)
  const before = await snapshot()
  vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('failed'))
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('原账本已保留'))
  expect(await snapshot()).toEqual(before)
})
it('服务层也能直接恢复深层代理', async () => {
  const before = await snapshot()
  await restoreWithPreview(reactive(await createBackup()))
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

it('设置页在预览后检测到账本变化时拒绝覆盖', async () => {
  await preview()
  await db.settings.update('0', { value: true })
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('预览后账本发生变化'))
  expect(view.find('.restore-dialog').exists()).toBe(false)
  expect((await db.settings.get('0'))?.value).toBe(true)
})

it('设置页标准备份异常时显示诊断导出入口并保留原始四表', async () => {
  await db.transactions.put({
    id: 'broken',
    type: 'expense',
    amount: 100,
    categoryId: 'missing-category',
    date: '2024-01-01',
    note: '异常账单',
    createdAt: 1,
    updatedAt: 1,
  })
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:diagnostic')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await view
    .findAll('button')
    .find((button) => button.text().includes('备份账本'))!
    .trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('无法生成标准备份'))
  const diagnosticButton = view.findAll('button').find((button) => button.text().includes('导出诊断备份'))
  expect(diagnosticButton?.exists()).toBe(true)
  await diagnosticButton!.trigger('click')
  await vi.waitFor(() => expect(url).toHaveBeenCalled())
  const blob = url.mock.calls.at(-1)?.[0] as Blob
  const diagnostic = JSON.parse(await blob.text()) as {
    restorable: boolean
    transactions: unknown[]
    integrityIssues: unknown[]
  }
  expect(diagnostic.restorable).toBe(false)
  expect(diagnostic.transactions).toHaveLength(2)
  expect(diagnostic.integrityIssues.length).toBeGreaterThan(0)
})

function backupButton(name: string) {
  return view.findAll('button').find((button) => button.text().includes(name))
}

it('标准导出失败清除旧成功提示，恢复健康文件后隐藏诊断入口', async () => {
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:normal')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await backupButton('备份账本')!.trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('备份文件已生成'))
  const blob = url.mock.calls[0][0] as Blob
  await db.transactions.update('t', { amount: -5 })
  await backupButton('备份账本')!.trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('无法生成标准备份'))
  expect(view.text()).not.toContain('备份文件已生成')
  expect(backupButton('导出诊断备份')).toBeDefined()
  const input = view.get('input[type=file]')
  Object.defineProperty(input.element, 'files', { value: [new File([await blob.text()], 'normal.json')] })
  await input.trigger('change')
  await vi.waitFor(() => expect(view.find('.dialog-button-danger').exists()).toBe(true))
  await view.get('.dialog-button-danger').trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('恢复成功'))
  expect(view.find('.notice-error').exists()).toBe(false)
  expect(backupButton('导出诊断备份')).toBeUndefined()
  expect(await db.transactions.get('t')).toMatchObject({ amount: 500 })
})

it('失败的诊断生成不下载文件、不显示成功，修复后可以重新导出', async () => {
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await db.settings.put({ key: 'binary', updatedAt: 3, value: /raw/ })
  await backupButton('备份账本')!.trigger('click')
  await vi.waitFor(() => expect(backupButton('导出诊断备份')).toBeDefined())
  await backupButton('导出诊断备份')!.trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('诊断备份失败'))
  expect(view.text()).toContain('RegExp')
  expect(view.text()).not.toContain('已生成')
  expect(url).not.toHaveBeenCalled()
  await db.settings.delete('binary')
  await backupButton('备份账本')!.trigger('click')
  await vi.waitFor(() => expect(view.text()).toContain('备份文件已生成'))
  expect(view.find('.notice-error').exists()).toBe(false)
  expect(backupButton('导出诊断备份')).toBeUndefined()
  expect(url).toHaveBeenCalledTimes(1)
})

it('连续点击备份或确认只产生一次下载和一次恢复事务', async () => {
  const url = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const button = backupButton('备份账本')!
  await Promise.all([button.trigger('click'), button.trigger('click')])
  await vi.waitFor(() => expect(view.text()).toContain('备份文件已生成'))
  expect(url).toHaveBeenCalledTimes(1)
  const input = view.get('input[type=file]')
  Object.defineProperty(input.element, 'files', {
    value: [new File([await (url.mock.calls[0][0] as Blob).text()], 'normal.json')],
  })
  await input.trigger('change')
  await vi.waitFor(() => expect(view.find('.dialog-button-danger').exists()).toBe(true))
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
  const confirm = view.get('.dialog-button-danger')
  await Promise.all([confirm.trigger('click'), confirm.trigger('click')])
  await vi.waitFor(() => expect(view.text()).toContain('恢复成功'))
  expect(clear).toHaveBeenCalledTimes(6)
})
