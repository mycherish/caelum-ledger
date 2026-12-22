// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import LoansView from '../../src/views/LoansView.vue'
import { db, initializeDatabase } from '../../src/repositories/db'
import { loanRepository } from '../../src/repositories/loan'
import { settingsRepository } from '../../src/repositories/settings'
import { localDate } from '../../src/domain/date'

const Blank = { render: () => null }
let wrapper: VueWrapper | undefined

async function mountLoans() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/loans', component: LoansView },
    ],
  })
  await router.push('/loans')
  await router.isReady()
  wrapper = mount(LoansView, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { teleport: true } },
  })
  await flushPromises()
  await vi.waitFor(() => expect(wrapper!.text()).not.toContain('正在读取借贷记录'))
  return wrapper
}

function button(w: VueWrapper, label: string) {
  const found = w.findAll('button').find((item) => item.text().trim() === label)
  expect(found, `未找到按钮：${label}`).toBeTruthy()
  return found!
}

async function openNewLoan(w: VueWrapper) {
  await button(w, '借出一笔').trigger('click')
  await nextTick()
  return w.get('.loan-dialog')
}

function seedLoan(overrides: Record<string, unknown> = {}) {
  return loanRepository.save({
    borrower: '小王',
    amount: 10000,
    date: '2024-01-01',
    note: '',
    ...overrides,
  })
}

beforeEach(async () => {
  vi.stubGlobal('confirm', vi.fn(() => true))
  await initializeDatabase()
  await db.loans.clear()
  await db.loanRepayments.clear()
  await settingsRepository.setLoanManagementEnabled(true)
})

afterEach(async () => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await db.delete()
})

describe('借贷管理表单与操作', () => {
  it('点击借出日期、预计归还日期和归还日期时打开对应的原生日历', async () => {
    await seedLoan()
    const w = await mountLoans()
    const dialog = await openNewLoan(w)
    const dates = dialog.findAll<HTMLInputElement>('input[type="date"]')
    const openLoanDate = vi.fn()
    const openDueDate = vi.fn()
    dates[0].element.showPicker = openLoanDate
    dates[1].element.showPicker = openDueDate
    await dates[0].trigger('click')
    expect(openLoanDate).toHaveBeenCalledOnce()
    expect(openDueDate).not.toHaveBeenCalled()
    await dates[1].trigger('click')
    expect(openDueDate).toHaveBeenCalledOnce()
    await dates[1].setValue(localDate())
    await w.get('.loan-date-clear').trigger('click')
    expect(openDueDate).toHaveBeenCalledOnce()

    await button(w, '取消').trigger('click')
    await w.get('.loan-card').trigger('click')
    await button(w, '记录归还').trigger('click')
    const repayment = w.get<HTMLInputElement>('.loan-dialog input[type="date"]')
    const openRepaymentDate = vi.fn()
    repayment.element.showPicker = openRepaymentDate
    await repayment.trigger('click')
    expect(openRepaymentDate).toHaveBeenCalledOnce()
  })

  it('浏览器不支持或拒绝 showPicker 时保留原生日期交互', async () => {
    const w = await mountLoans()
    const dialog = await openNewLoan(w)
    const date = dialog.get<HTMLInputElement>('input[type="date"]')
    const denied = () => {
      throw new DOMException('受限', 'NotAllowedError')
    }
    for (const showPicker of [undefined, denied]) {
      Object.defineProperty(date.element, 'showPicker', { configurable: true, value: showPicker })
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      date.element.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(false)
    }
    await date.setValue('2024-02-01')
    expect(w.get('.loan-dialog').text()).toContain('2024年2月1日')
  })

  it('借出日期与预计归还日期并排，提供占位、可选标记和清除操作', async () => {
    const w = await mountLoans()
    const dialog = await openNewLoan(w)
    const pair = dialog.get('.loan-date-pair')
    const dates = pair.findAll('input[type="date"]')
    expect(dates).toHaveLength(2)
    expect(pair.text()).toContain('借出日期')
    expect(pair.text()).toContain('预计归还日期')
    expect(pair.text()).toContain('可选')
    expect(dialog.find('input[placeholder="例如：小王"]').exists()).toBe(true)
    expect(dialog.find('input[placeholder="例如：现金、银行卡"]').exists()).toBe(true)
    expect(pair.find('.loan-date-clear').exists()).toBe(false)
    await dates[1].setValue(localDate())
    await nextTick()
    const [year, month, day] = localDate().split('-')
    expect(w.get('.loan-date-pair').findAll('.loan-date-field')[1].text()).toContain(`${year}年${Number(month)}月${Number(day)}日`)
    const clear = w.get('.loan-date-clear')
    expect(clear.attributes('aria-label')).toBe('清除预计归还日期')
    await clear.trigger('click')
    await nextTick()
    expect((w.get('.loan-date-pair').findAll('input[type="date"]')[1].element as HTMLInputElement).value).toBe('')
    expect(w.find('.loan-date-clear').exists()).toBe(false)
    expect(w.get('.loan-dialog').text()).toContain('可选')
    await vi.waitFor(() => expect(document.activeElement).toBe(w.get('.loan-date-pair').findAll('input[type="date"]')[1].element))
  })

  it('编辑借出款时回填日期并允许清除预计归还日期', async () => {
    const loan = await seedLoan({ dueDate: '2024-03-01' })
    const w = await mountLoans()
    await w.get('.loan-card').trigger('click')
    const edit = button(w, '编辑')
    ;(edit.element as HTMLElement).focus()
    await edit.trigger('click')
    await vi.waitFor(() => expect(w.find('.loan-dialog').exists()).toBe(true))
    const dialog = w.get('.loan-dialog')
    expect(dialog.text()).toContain('编辑借出款')
    const dates = dialog.get('.loan-date-pair').findAll('input[type="date"]')
    expect((dates[1].element as HTMLInputElement).value).toBe('2024-03-01')
    await dialog.get('.loan-date-clear').trigger('click')
    await nextTick()
    expect((w.get('.loan-date-pair').findAll('input[type="date"]')[1].element as HTMLInputElement).value).toBe('')
    await button(w, '保存').trigger('click')
    await vi.waitFor(async () => expect((await db.loans.get(loan.id))?.dueDate).toBeUndefined())
    await vi.waitFor(() => expect(document.activeElement).toBe(w.get('.loans-head h1').element))
  })

  it.each([
    ['借出一笔', '借款人不能为空'],
    ['记录归还', '归还金额'],
  ])('%s保存失败后聚焦按钮上方的错误提示，Esc 关闭并归还焦点', async (action, message) => {
    const loan = await seedLoan()
    const w = await mountLoans()
    if (action === '记录归还') await w.get('.loan-card').trigger('click')
    const opener = button(w, action)
    opener.element.focus()
    await opener.trigger('click')
    const dialog = w.get('.loan-dialog')
    expect(dialog.text()).toContain(action)
    if (action === '记录归还') await dialog.get('input[inputmode="decimal"]').setValue('0')
    const save = button(w, '保存')
    save.element.focus()
    await save.trigger('click')
    await vi.waitFor(() => expect(w.find('.loan-dialog [role="alert"]').exists()).toBe(true))
    const alert = w.get('.loan-dialog [role="alert"]')
    expect(alert.text()).toContain(message)
    expect(
      alert.element.compareDocumentPosition(w.get('.loan-dialog-actions').element) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(document.activeElement).toBe(alert.element)
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(w.find('.loan-dialog').exists()).toBe(false)
    expect(document.activeElement).toBe(opener.element)
    expect(await db.loans.get(loan.id)).toBeTruthy()
    expect(await db.loanRepayments.count()).toBe(0)
  })

  it('未结清且有归还记录时保留记录归还，但禁用借出款删除并说明原因', async () => {
    const loan = await seedLoan()
    await loanRepository.saveRepayment({ loanId: loan.id, amount: 4000, date: '2024-01-05', note: '' })
    const w = await mountLoans()
    await w.get('.loan-card').trigger('click')
    const actions = w.get('.loan-actions')
    expect(actions.text()).toContain('记录归还')
    const deleteButton = actions.findAll('button').find((item) => item.text() === '删除')!
    expect(deleteButton.attributes('disabled')).toBeDefined()
    expect(deleteButton.attributes('title')).toContain('已有归还记录')
    const hint = w.get('.loan-delete-hint')
    expect(hint.text()).toContain('已有归还记录')
    expect(deleteButton.attributes('aria-describedby')).toBe(hint.attributes('id'))
  })

  it('已结清借出款隐藏记录归还，仍可编辑并保留删除禁用原因', async () => {
    const loan = await seedLoan()
    await loanRepository.saveRepayment({ loanId: loan.id, amount: 10000, date: '2024-01-05', note: '' })
    const w = await mountLoans()
    await w.findAll('.loan-filter button').find((item) => item.text() === '已结清')!.trigger('click')
    await nextTick()
    await w.get('.loan-card').trigger('click')
    const actions = w.get('.loan-actions')
    expect(actions.text()).not.toContain('记录归还')
    expect(actions.text()).toContain('编辑')
    expect(actions.text()).toContain('删除')
    expect(actions.findAll('button').find((item) => item.text() === '删除')!.attributes('disabled')).toBeDefined()
    expect(w.get('.loan-delete-hint').text()).toContain('已有归还记录')
  })

  it('没有归还记录的借出款可以删除', async () => {
    await seedLoan()
    const w = await mountLoans()
    await w.get('.loan-card').trigger('click')
    const actions = w.get('.loan-actions')
    expect(actions.text()).toContain('记录归还')
    expect(actions.findAll('button').find((item) => item.text() === '删除')!.attributes('disabled')).toBeUndefined()
    expect(w.find('.loan-delete-hint').exists()).toBe(false)
  })

  it('表单打开后聚焦对话框，Tab 按完整顺序循环，Esc 关闭并归还焦点', async () => {
    const w = await mountLoans()
    const trigger = button(w, '借出一笔')
    ;(trigger.element as HTMLElement).focus()
    await trigger.trigger('click')
    await flushPromises()
    await nextTick()
    expect(document.activeElement).toBe(w.get('.loan-dialog').element)
    await w.get('.loan-dialog').trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(w.get('.loan-dialog input').element)

    await w.get('.loan-date-pair').findAll('input[type="date"]')[1].setValue(localDate())
    await nextTick()
    const due = w.get('.loan-date-pair').findAll('input[type="date"]')[1]
    ;(due.element as HTMLElement).focus()
    await due.trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(w.get('.loan-date-clear').element)
    await w.get('.loan-date-clear').trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(w.get('input[placeholder="例如：现金、银行卡"]').element)

    const note = w.get('.loan-dialog textarea')
    ;(note.element as HTMLElement).focus()
    await note.trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(button(w, '取消').element)
    await button(w, '取消').trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(button(w, '保存').element)
    await button(w, '保存').trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(w.get('.loan-dialog input').element)
    await w.get('.loan-dialog input').trigger('keydown', { key: 'Tab', shiftKey: true })
    await nextTick()
    expect(document.activeElement).toBe(button(w, '保存').element)

    await w.get('.loan-dialog').trigger('keydown', { key: 'Escape' })
    await nextTick()
    await flushPromises()
    expect(w.find('.loan-dialog').exists()).toBe(false)
    expect(document.activeElement).toBe(button(w, '借出一笔').element)
  })

  it('保存借出款成功后重新载入列表，焦点落在列表标题', async () => {
    const w = await mountLoans()
    await button(w, '借出一笔').trigger('click')
    await nextTick()
    await w.get('.loan-dialog input[autocomplete="off"]').setValue('小王')
    await w.get('.loan-dialog input[inputmode="decimal"]').setValue('100.00')
    await nextTick()
    await button(w, '保存').trigger('click')
    await vi.waitFor(() => expect(w.find('.loan-dialog').exists()).toBe(false))
    await vi.waitFor(() => expect(w.find('.loan-card').exists()).toBe(true))
    await vi.waitFor(() => expect(document.activeElement).toBe(w.get('.loans-head h1').element))
  })
})
