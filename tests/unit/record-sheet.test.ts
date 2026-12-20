// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import RecordSheet from '../../src/components/RecordSheet.vue'
import { localDate, localTime } from '../../src/domain/date'
import type { Category, Transaction } from '../../src/domain/types'

const repo = vi.hoisted(() => ({
  categories: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
}))

vi.mock('../../src/repositories/ledger', () => ({ ledgerRepository: repo }))
const refundRepo = vi.hoisted(() => ({ forTransaction: vi.fn(), save: vi.fn(), remove: vi.fn() }))
vi.mock('../../src/repositories/refund', () => ({ refundRepository: refundRepo }))

const CATEGORIES: Category[] = [
  { id: 'expense-0', name: '餐饮', type: 'expense', icon: '餐', sortOrder: 1, isActive: true },
  { id: 'expense-1', name: '交通', type: 'expense', icon: '行', sortOrder: 2, isActive: true },
  { id: 'income-0', name: '工资', type: 'income', icon: '薪', sortOrder: 1, isActive: true },
  { id: 'expense-9', name: '旧分类', type: 'expense', icon: '旧', sortOrder: 9, isActive: false },
]

const ROW: Transaction = {
  id: 'tx-1',
  type: 'expense',
  amount: 1234,
  categoryId: 'expense-1',
  date: '2026-12-01',
  note: '地铁 · 通勤',
  createdAt: 111000,
  updatedAt: 222000,
}

let historySequence = 0
function historyRow(project: string, date: string, overrides: Partial<Transaction> = {}): Transaction {
  historySequence += 1
  return { ...ROW, id: 'history-' + historySequence, project, date, note: '', createdAt: historySequence, updatedAt: historySequence, ...overrides }
}

const Blank = { render: () => null }
function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/record', component: Blank, meta: { overlay: true } },
      { path: '/statistics', component: Blank },
    ],
  })
}

function stubMotionPreferences(reduce: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

let wrappers: Array<{ unmount: () => void }> = [];

async function mountSheet(props: Record<string, unknown> = {}) {
  const router = makeRouter();
  await router.push('/record');
  await router.isReady();
  const wrapper = mount(RecordSheet, {
    // teleport=false：底部 Modal 留在 wrapper 内便于断言；真实 Teleport 由 BottomSheet 单测覆盖。
    props: { teleport: false, ...props },
    global: { plugins: [router] },
    attachTo: document.body,
  });
  wrappers.push(wrapper);
  await flushPromises();
  await nextTick();
  return { wrapper, router };
}

async function settle() {
  await flushPromises();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flushPromises();
  await nextTick();
}

type Wrapper = Awaited<ReturnType<typeof mountSheet>>['wrapper'];

function keypad(wrapper: Wrapper, text: string) {
  const key = wrapper.findAll('.cl-keypad-key').find((item) => item.text() === text);
  if (!key) throw new Error('keypad key not found: ' + text);
  return key;
}

function buttonByText(wrapper: Wrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().trim() === text);
  if (!button) throw new Error('button not found: ' + text);
  return button;
}

function deleteModeButton(wrapper: Wrapper, index: number) {
  const button = wrapper.findAll('.cl-confirm-actions button')[index];
  if (!button) throw new Error('confirm action button not found: ' + index);
  return button;
}

describe('RecordSheet', () => {
  beforeEach(() => {
    stubMotionPreferences(true);
    refundRepo.forTransaction.mockReset().mockResolvedValue([])
    refundRepo.save.mockReset().mockResolvedValue('r')
    refundRepo.remove.mockReset().mockResolvedValue(undefined)
    repo.categories.mockReset().mockResolvedValue(CATEGORIES.map((item) => ({ ...item })));
    repo.get.mockReset().mockResolvedValue(undefined);
    repo.save.mockReset().mockResolvedValue(undefined);
    repo.remove.mockReset().mockResolvedValue(undefined);
    repo.list.mockReset().mockResolvedValue([]);
  });

  afterEach(() => {
    for (const wrapper of wrappers) wrapper.unmount();
    wrappers = [];
    delete (window as unknown as { visualViewport?: unknown }).visualViewport;
  });

  it('新建默认：标题记一笔、支出选中、首个分类、今天、金额空、保存禁用', async () => {
    const { wrapper } = await mountSheet();

    expect(wrapper.get('.cl-sheet-title').text()).toBe('记一笔');
    const pressed = wrapper.findAll('.cl-segment button').filter((item) => item.attributes('aria-pressed') === 'true');
    expect(pressed.map((item) => item.text())).toEqual(['支出']);
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('餐饮');
    expect((wrapper.get('input[type="date"]').element as HTMLInputElement).value).toBe(localDate());
    const [year, month, day] = localDate().split('-');
    expect(wrapper.get('.cl-field-value').text()).toBe(`${year}年${Number(month)}月${Number(day)}日`);
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined();
  });

  it('项目在并排的日期与时间之前，备注在最后，旧记录未设时间时不补当前时间', async () => {
    repo.get.mockResolvedValue({ ...ROW, date: '2024-12-31', project: '家庭' })
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    expect(wrapper.findAll('.cl-field-card input').map((item) => item.attributes('aria-label'))).toEqual([
      '项目',
      '日期',
      '时间',
      '备注',
    ])
    expect(wrapper.findAll('.cl-field-pair input').map((item) => item.attributes('type'))).toEqual(['date', 'time'])
    expect(wrapper.get('.cl-field-time-value').text()).toBe('选择时间')
    expect(wrapper.find('.cl-field-clear').exists()).toBe(false)
    await wrapper.get('.cl-save-button').trigger('click')
    await settle()
    expect(repo.save.mock.calls[0][0]).toMatchObject({
      id: ROW.id,
      date: '2024-12-31',
      project: '家庭',
      note: ROW.note,
    })
    expect(repo.save.mock.calls[0][0].time).toBeUndefined()
  })

  it('清空日期阻止保存，重选日期不改时间，放弃修改不写入', async () => {
    repo.get.mockResolvedValue({ ...ROW, time: '23:59', date: '2024-12-31' })
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    const date = wrapper.get('input[type=date]')
    await date.setValue('')
    expect(wrapper.text()).toContain('请选择日期')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await date.setValue('2024-12-30')
    expect(wrapper.get('.cl-field-time-value').text()).toBe('23:59')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined()
    await wrapper.get('.cl-sheet-cancel').trigger('click')
    await wrapper.get('.cl-discard-confirm').trigger('click')
    await settle()
    expect(repo.save).not.toHaveBeenCalled()
  })

  const expense = { ...ROW, date: '2023-12-01', project: '通勤' }
  const refund = { id: 'r', transactionId: ROW.id, amount: 234, date: '2024-01-01', note: '差价', createdAt: 1, updatedAt: 1 }

  it('仅已保存的原支出可发起退款，自动填入余额，首个数字替换默认值', async () => {
    repo.get.mockResolvedValue(expense)
    refundRepo.forTransaction.mockResolvedValue([refund])
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    expect(wrapper.text()).toContain('剩余可退 ¥10.00')
    expect(buttonByText(wrapper, '收入').attributes('disabled')).toBeDefined()
    await wrapper.get('.cl-sheet-delete').trigger('click')
    expect(wrapper.text()).toContain('请先在退款明细')
    await buttonByText(wrapper, '记录退款').trigger('click')
    expect(wrapper.get('.cl-amount-value').text()).toContain('10')
    expect(wrapper.find('.cl-segment').exists()).toBe(false)
    expect(wrapper.find('.cl-category-block').exists()).toBe(false)
    expect(wrapper.find('.cl-sheet-delete').exists()).toBe(false)
    expect(wrapper.get('input[type=date]').attributes('min')).toBe(expense.date)
    expect(wrapper.find('.cl-field-pair').exists()).toBe(false)
    expect(wrapper.find('input[aria-label="项目"]').exists()).toBe(false)
    await keypad(wrapper, '2').trigger('click')
    await keypad(wrapper, '0').trigger('click')
    expect(wrapper.text()).toContain('最多可退 ¥10.00')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await buttonByText(wrapper, '全部退款').trigger('click')
    await keypad(wrapper, '5').trigger('click')
    await wrapper.get('input[aria-label="备注"]').setValue('退差价')
    await wrapper.get('.cl-save-button').trigger('click')
    await settle()
    expect(refundRepo.save).toHaveBeenCalledWith(expect.objectContaining({ transactionId: ROW.id, amount: 500, note: '退差价', date: localDate() }))
    expect(repo.save).not.toHaveBeenCalled()
  })

  it('全额退款后只显示明细，编辑时包含自身可退额度，取消修改能返回原单', async () => {
    repo.get.mockResolvedValue(expense)
    refundRepo.forTransaction.mockResolvedValue([{ ...refund, amount: expense.amount }])
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    expect(wrapper.text()).toContain('已全额退款')
    expect(wrapper.text()).not.toContain('记录退款')
    await wrapper.get('details button').trigger('click')
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑退款')
    expect(wrapper.text()).toContain('本次最多可退 ¥12.34')
    await wrapper.get('input[aria-label="备注"]').setValue('变更')
    await wrapper.get('button.refund-row').trigger('click')
    await buttonByText(wrapper, '放弃').trigger('click')
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单')
    expect((wrapper.get('input[aria-label="备注"]').element as HTMLInputElement).value).toBe(expense.note)
    await wrapper.get('details button').trigger('click')
    await wrapper.get('input[type=date]').setValue('2023-11-01')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await wrapper.get('input[type=date]').setValue('2024-02-01')
    await wrapper.get('.cl-save-button').trigger('click')
    expect(refundRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'r', amount: 1234, date: '2024-02-01' }),
      expect.objectContaining({ id: 'r' }),
    )
  })

  it('切换回顶部，阻止重复提交，写入失败时保留退款输入', async () => {
    repo.get.mockResolvedValue(expense)
    let fail!: (error: Error) => void
    refundRepo.save.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    const body = wrapper.get('.cl-sheet-body').element
    body.scrollTop = 100
    await buttonByText(wrapper, '记录退款').trigger('click')
    expect(body.scrollTop).toBe(0)
    expect(document.activeElement).toBe(wrapper.get('.cl-sheet-panel').element)
    await keypad(wrapper, '3').trigger('click')
    await wrapper.get('.cl-save-button').trigger('click')
    await wrapper.get('.cl-save-button').trigger('click')
    expect(refundRepo.save).toHaveBeenCalledTimes(1)
    fail(new Error('累计退款不能超过原账单金额'))
    await settle()
    expect(wrapper.get('.cl-form-banner').text()).toContain('累计退款不能超过')
    expect(wrapper.get('.cl-amount-value').text()).toContain('3')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined()
  })

  it('从退款流水直接编辑与删除，先确认，保留原单', async () => {
    repo.get.mockResolvedValue(expense)
    refundRepo.forTransaction.mockResolvedValue([refund])
    const { wrapper } = await mountSheet({ editingId: ROW.id, refundId: 'r' })
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑退款')
    await wrapper.get('.cl-sheet-delete').trigger('click')
    expect(wrapper.text()).toContain('删除这笔退款')
    expect(refundRepo.remove).not.toHaveBeenCalled()
    await buttonByText(wrapper, '确认删除').trigger('click')
    await settle()
    expect(refundRepo.remove).toHaveBeenCalledWith('r', expect.objectContaining({ id: 'r' }))
    expect(repo.remove).not.toHaveBeenCalled()
  })

  it('收入不出现退款入口，失效退款链接不会误改原账单', async () => {
    repo.get.mockResolvedValue({ ...expense, type: 'income', categoryId: 'income-0' })
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    expect(wrapper.find('.refund-panel').exists()).toBe(false)
    const other = await mountSheet({ editingId: ROW.id, refundId: 'missing' })
    expect(other.wrapper.text()).toContain('退款记录不存在')
    expect(other.wrapper.find('.cl-save-button').exists()).toBe(false)
  })

  it('编辑态回填金额 / 分类 / 日期 / 备注，并显示删除入口', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
    expect(wrapper.get('.cl-amount-value').text()).toContain('12.34');
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('交通');
    expect((wrapper.get('input[type="date"]').element as HTMLInputElement).value).toBe('2026-12-01');
    expect((wrapper.get('input[aria-label="备注"]').element as HTMLInputElement).value).toBe('地铁 · 通勤')
    expect(wrapper.get('.cl-sheet-delete').text()).toBe('删除');
  });

  it('分类按钮逐个点击都能切换选中，并随收支类型切换到对应分类', async () => {
    const { wrapper } = await mountSheet();
    const tiles = wrapper.findAll('.cl-cat-tile');
    expect(tiles.length).toBeGreaterThanOrEqual(2);

    await tiles[1].trigger('click');
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('交通');
    expect(tiles[1].attributes('aria-pressed')).toBe('true');

    const income = wrapper.findAll('.cl-segment button').find((item) => item.text() === '收入')!;
    await income.trigger('click');
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('工资');
    expect(wrapper.findAll('.cl-cat-tile').map((item) => item.text())).toEqual([expect.stringContaining('工资')]);
  });

  it('修改日期与备注后保存，写入的是修改后的值', async () => {
    const { wrapper } = await mountSheet();
    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('input[type="date"]').setValue('2026-12-02');
    expect(wrapper.get('.cl-field-value').text()).toBe('2026年12月2日');
    await wrapper.get('input[aria-label="备注"]').setValue('午饭 · 面馆')
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(repo.save).toHaveBeenCalledTimes(1);
    const saved = repo.save.mock.calls[0][0] as Transaction;
    expect(saved.date).toBe('2026-12-02');
    expect(saved.note).toBe('午饭 · 面馆');
    expect(saved.amount).toBe(100);
  });

  it('编辑保存不改变原 id 与 createdAt', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(repo.save).toHaveBeenCalledTimes(1);
    const saved = repo.save.mock.calls[0][0] as Transaction;
    expect(saved.id).toBe('tx-1');
    expect(saved.createdAt).toBe(111000);
    expect(saved.updatedAt).toBeGreaterThanOrEqual(111000);
    expect(saved.amount).toBe(1234);
  });

  it('编辑已导入账单时回填时间、项目并保留 importKey', async () => {
    repo.get.mockResolvedValue({ ...ROW, time: '17:04', project: 'Coffee', importKey: 'csv:abc' });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    expect((wrapper.get('input[aria-label="时间"]').element as HTMLInputElement).value).toBe('17:04');
    expect((wrapper.get('input[aria-label="项目"]').element as HTMLInputElement).value).toBe('Coffee');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(repo.save.mock.calls[0][0]).toMatchObject({ id: 'tx-1', time: '17:04', project: 'Coffee', importKey: 'csv:abc' });
  });

  it('新记录默认当前本地时间：可见文本与原生 time 值一致，可清空后保存为无时间', async () => {
    const { wrapper } = await mountSheet();
    const timeInput = wrapper.get('input[aria-label="时间"]');
    const timeRow = wrapper.get('.cl-field-control--time')
    const visibleTime = () => timeRow.get('.cl-field-value');
    expect((timeInput.element as HTMLInputElement).value).toBe(localTime());
    expect(visibleTime().text()).toBe(localTime());
    expect(visibleTime().attributes('aria-hidden')).toBe('true');
    expect(timeInput.classes()).toContain('cl-field-input--time');

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('button[aria-label="清除时间"]').trigger('click');
    expect((timeInput.element as HTMLInputElement).value).toBe('');
    expect(visibleTime().text()).toBe('选择时间');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(repo.save).toHaveBeenCalledTimes(1);
    const saved = repo.save.mock.calls[0][0] as Transaction;
    expect(saved.time).toBeUndefined();
  });

  it('保存成功后关闭 Sheet 并回到账本（带 saved=1）', async () => {
    const { wrapper, router } = await mountSheet();

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(repo.save).toHaveBeenCalledTimes(1);
    expect((repo.save.mock.calls[0][0] as Transaction).amount).toBe(100);
    expect(router.currentRoute.value.fullPath).toBe('/?saved=1');
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined();
  });

  it('保存失败：留在 Sheet、显示中文错误、按钮恢复可点', async () => {
    repo.save.mockRejectedValue(new Error('写入失败'));
    const { wrapper, router } = await mountSheet();

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(wrapper.get('.cl-inline-error').text()).toContain('保存失败：写入失败');
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    expect(router.currentRoute.value.fullPath).toBe('/record');
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined();
  });

  it('保存中：按钮显示保存中…，取消不能关闭 Sheet', async () => {
    let resolveSave: (value?: unknown) => void = () => undefined;
    repo.save.mockImplementation(() => new Promise((resolve) => { resolveSave = resolve; }));
    const { wrapper, router } = await mountSheet();

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('.cl-save-button').trigger('click');
    await nextTick();
    expect(wrapper.get('.cl-save-button').text()).toBe('保存中…');

    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    expect(router.currentRoute.value.fullPath).toBe('/record');

    resolveSave(undefined);
    await settle();
    expect(router.currentRoute.value.fullPath).toBe('/?saved=1');
  });

  it('删除确认态：同一 Sheet 切换、显示摘要与不可恢复提示、不直接删除', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();

    expect(wrapper.get('.cl-sheet-title').text()).toBe('删除账单');
    const text = wrapper.get('.cl-delete-confirm').text();
    expect(text).toContain('¥12.34');
    expect(text).toContain('交通');
    expect(text).toContain('2026-12-01');
    expect(text).toContain('删除后无法恢复');
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('取消删除回到编辑态，草稿完整保留', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('input[aria-label="备注"]').setValue('改过的备注')
    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    await deleteModeButton(wrapper, 0).trigger('click');
    await nextTick();

    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
    expect((wrapper.get('input[aria-label="备注"]').element as HTMLInputElement).value).toBe('改过的备注')
    expect(wrapper.get('.cl-sheet-delete').exists()).toBe(true);
  });

  it('确认删除：调用 remove(id) 后关闭并回到账本', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper, router } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    await buttonByText(wrapper, '确认删除').trigger('click');
    await settle();

    expect(repo.remove).toHaveBeenCalledWith('tx-1', expect.objectContaining({ id: 'tx-1' }));
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('删除失败：保留删除确认态，并用共享错误样式展示原因', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    repo.remove.mockRejectedValue(new Error('写入失败'));
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    await buttonByText(wrapper, '确认删除').trigger('click');
    await settle();

    const error = wrapper.get('.cl-form-error');
    expect(error.text()).toContain('删除失败：写入失败');
    expect(error.attributes('role')).toBe('alert');
    expect(wrapper.get('.cl-delete-confirm').exists()).toBe(true);
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
  });

  it('删除中重复点击只删除一次', async () => {
    let resolveRemove: (value?: unknown) => void = () => undefined;
    repo.remove.mockImplementation(() => new Promise((resolve) => { resolveRemove = resolve; }));
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    const confirm = buttonByText(wrapper, '确认删除');
    await confirm.trigger('click');
    await confirm.trigger('click');
    await nextTick();

    expect(repo.remove).toHaveBeenCalledTimes(1);
    resolveRemove(undefined);
    await settle();
  });

  it('未修改时取消：直接关闭并回到账本', async () => {
    const { wrapper, router } = await mountSheet();

    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await settle();

    expect(wrapper.find('.cl-discard-bar').exists()).toBe(false);
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('有未保存修改时取消：先出放弃确认条，继续编辑不关，放弃才关闭且不保存', async () => {
    const { wrapper, router } = await mountSheet();

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.get('.cl-discard-bar').text()).toContain('放弃这笔记录？');
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();

    await buttonByText(wrapper, '继续编辑').trigger('click');
    await nextTick();
    expect(wrapper.find('.cl-discard-bar').exists()).toBe(false);
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();

    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    await buttonByText(wrapper, '放弃').trigger('click');
    await settle();

    expect(repo.save).not.toHaveBeenCalled();
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('编辑态账单不存在：错误卡 + 无键区/保存，可返回账本', async () => {
    const { wrapper, router } = await mountSheet({ editingId: 'missing' });

    expect(wrapper.get('.cl-sheet-error').text()).toContain('账单不存在或已被删除');
    expect(wrapper.find('.cl-keypad').exists()).toBe(false);
    expect(wrapper.find('.cl-save-button').exists()).toBe(false);
    await buttonByText(wrapper, '返回账本').trigger('click');
    await settle();
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('软键盘弹起：键区隐藏、保存按钮仍在、Sheet 带上键盘 inset', async () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 400, offsetTop: 0, addEventListener: () => undefined, removeEventListener: () => undefined },
    });
    const { wrapper } = await mountSheet();

    expect(wrapper.get('dialog').classes()).toContain('cl-sheet--keyboard');
    expect((wrapper.get('dialog').element as HTMLElement).style.getPropertyValue('--cl-sheet-kb')).not.toBe('');
    expect(wrapper.get('.cl-keypad').isVisible()).toBe(false);
    expect(wrapper.get('.cl-save-button').isVisible()).toBe(true);
  });

  it('软键盘把 visualViewport 向下平移时，Sheet 顶部跟随 offsetTop，不再把取消顶出可视区', async () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 340, offsetTop: 100, addEventListener: () => undefined, removeEventListener: () => undefined },
    });
    const { wrapper } = await mountSheet();
    const dialog = wrapper.get('dialog').element as HTMLElement;

    expect(wrapper.get('dialog').classes()).toContain('cl-sheet--keyboard');
    expect(dialog.style.getPropertyValue('--cl-sheet-kb')).toBe(`${window.innerHeight - 340 - 100}px`);
    expect(dialog.style.getPropertyValue('--cl-sheet-vv-top')).toBe('100px');
    expect(wrapper.get('.cl-sheet-cancel').isVisible()).toBe(true);
  });

  it('键盘动画逐帧缩小可视视口时，每次 inset 变化都会重新把活动输入滚入视野', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    const { wrapper } = await mountSheet();
    const noteInput = wrapper.get('input[aria-label="备注"]').element as HTMLInputElement
    const scrollIntoView = vi.fn();
    Object.defineProperty(noteInput, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    noteInput.focus();

    viewport.height = window.innerHeight - 150;
    viewport.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    await flushPromises();
    await nextTick();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // 键盘继续上顶，Sheet 的中间滚动区再次缩短；仅仅第一次打开时 scrollIntoView 不够。
    viewport.height = window.innerHeight - 300;
    viewport.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    await flushPromises();
    await nextTick();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView.mock.calls.at(-1)?.[0]).toMatchObject({ block: 'center' });

    // 键盘收起只恢复布局，不再多滚一次。
    viewport.height = window.innerHeight;
    viewport.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    await flushPromises();
    await nextTick();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it('空项目输入框聚焦时显示常用 Top 6 和最近 Top 5，两组合并无重复', async () => {
    const frequentNames = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'];
    const history = frequentNames.flatMap((name, index) => [
      historyRow(name, `2026-10-0${index + 1}`),
      historyRow(name, `2026-10-0${index + 1}`, { note: '第二笔' }),
    ]);
    history.push(historyRow('RecentG', '2026-11-20'), historyRow('RecentH', '2026-11-21'));
    repo.list.mockResolvedValue(history);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');

    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);
    await input.trigger('focus');
    await nextTick();

    expect(wrapper.findAll('.cl-suggestion-label').map(item => item.text())).toEqual(['常用', '最近']);
    const tags = wrapper.findAll('.cl-suggestion-group').map(group => group.findAll('.cl-project-tag span').map(item => item.text()));
    expect(tags[0]).toEqual(['Zeta', 'Epsilon', 'Delta', 'Gamma', 'Beta', 'Alpha']);
    expect(tags[1]).toEqual(['RecentH', 'RecentG']);
    expect(tags[0].filter(name => tags[1].includes(name))).toEqual([]);
  });

  it('输入 Sub / Americano 实时推荐但不自动改输入；点击标签才填入', async () => {
    repo.list.mockResolvedValue([
      historyRow('Subway', '2026-11-01'),
      historyRow('Coffee', '2026-11-11', { note: '原项目：Americano' }),
    ]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');
    await input.trigger('focus');
    await input.setValue('Sub');
    await nextTick();

    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toContain('Subway');
    expect((input.element as HTMLInputElement).value).toBe('Sub');
    const subwayTag = wrapper.findAll('.cl-project-tag').find(tag => tag.get('span').text() === 'Subway');
    await subwayTag!.trigger('click');
    await nextTick();
    expect((input.element as HTMLInputElement).value).toBe('Subway');
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);

    await input.setValue(' Americano ');
    await nextTick();
    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toContain('Coffee');
    expect((input.element as HTMLInputElement).value).toBe(' Americano ');
    const coffeeTag = wrapper.findAll('.cl-project-tag').find(tag => tag.get('span').text() === 'Coffee');
    await coffeeTag!.trigger('click');
    await nextTick();
    expect((input.element as HTMLInputElement).value).toBe('Coffee');
  });

  it('项目区域内部移动焦点不关闭，进入日期或离开页面时关闭推荐', async () => {
    repo.list.mockResolvedValue([historyRow('Coffee', '2026-11-01'), historyRow('Lunch', '2026-11-02')])
    const { wrapper } = await mountSheet()
    const input = wrapper.get<HTMLInputElement>('input[aria-label="项目"]').element
    input.focus()
    await nextTick()
    const buttons = wrapper.findAll<HTMLButtonElement>('.cl-project-tag')
    expect(buttons).toHaveLength(2)
    for (const target of [buttons[0].element, buttons[1].element, input, buttons[0].element]) {
      target.focus()
      await nextTick()
      expect(document.activeElement).toBe(target)
      expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true)
    }
    wrapper.get<HTMLInputElement>('input[type=date]').element.focus()
    await nextTick()
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false)
    input.focus()
    await nextTick()
    input.blur()
    await nextTick()
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false)
  })

  it('项目推荐显示期间取消按压会释放布局保护', async () => {
    const { wrapper } = await mountSheet()
    const input = wrapper.get<HTMLInputElement>('input[aria-label="项目"]')
    input.element.focus()
    await input.setValue('新项目')
    const date = wrapper.get<HTMLInputElement>('input[type=date]').element
    date.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true }))
    date.focus()
    await nextTick()
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true)
    window.dispatchEvent(new PointerEvent('pointercancel', { isPrimary: true }))
    await settle()
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false)
  })

  it('搜索不到历史项目时仍可直接输入新项目并保存', async () => {
    repo.list.mockResolvedValue([historyRow('Subway', '2026-11-01')]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');
    await input.trigger('focus');
    await input.setValue('  我的新项目  ');
    await nextTick();
    expect(wrapper.text()).toContain('没有匹配的历史项目，可直接输入新项目');
    expect((input.element as HTMLInputElement).value).toBe('  我的新项目  ');

    await keypad(wrapper, '1').trigger('click');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(repo.save.mock.calls[0][0]).toMatchObject({ project: '我的新项目', amount: 100 });
  });

  it('分类默认只展示一行常用 4 个；展开全部后选中分类会自动收起并保留选中项', async () => {
    const six: Category[] = [
      { id: 'expense-0', name: '餐饮', type: 'expense', icon: '餐', sortOrder: 1, isActive: true },
      { id: 'expense-1', name: '交通', type: 'expense', icon: '行', sortOrder: 2, isActive: true },
      { id: 'expense-2', name: '购物', type: 'expense', icon: '购', sortOrder: 3, isActive: true },
      { id: 'expense-3', name: '居住', type: 'expense', icon: '居', sortOrder: 4, isActive: true },
      { id: 'expense-4', name: '娱乐', type: 'expense', icon: '娱', sortOrder: 5, isActive: true },
      { id: 'expense-5', name: '医疗', type: 'expense', icon: '医', sortOrder: 6, isActive: true },
    ];
    repo.categories.mockResolvedValue(six);
    const { wrapper } = await mountSheet();
    const tileNames = () => wrapper.findAll('.cl-cat-tile small').map(item => item.text());
    const toggle = wrapper.get('.cl-cat-toggle');

    const toggleMeta = () => wrapper.get('.cl-cat-toggle-meta').text();
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住']);
    expect(toggle.text()).toContain('展开全部');
    expect(toggleMeta()).toBe('还有 2 个');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(toggle.classes()).not.toContain('cl-cat-toggle--expanded');
    expect(wrapper.get('.cl-cat-toggle-chevron').attributes('aria-hidden')).toBe('true');

    await toggle.trigger('click');
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住', '娱乐', '医疗']);
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('true');
    expect(wrapper.get('.cl-cat-toggle').classes()).toContain('cl-cat-toggle--expanded');
    expect(toggleMeta()).toBe('已显示全部 6 个');

    await wrapper.findAll('.cl-cat-tile').find(item => item.text().includes('医疗'))!.trigger('click');
    expect(tileNames()).toEqual(['医疗', '餐饮', '交通', '购物']);
    expect(wrapper.get('.cl-cat-tile--chosen small').text()).toBe('医疗');
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('false');
    expect(wrapper.get('.cl-cat-toggle').text()).toContain('展开全部');
    expect(toggleMeta()).toBe('还有 2 个');
  });

  it('展开分类后按钮留在可视区，收起后可再次点击，避免状态提示被新增分类挤到屏外', async () => {
    const six: Category[] = ['餐饮', '交通', '购物', '居住', '娱乐', '医疗'].map((name, index) => ({
      id: `expense-${index}`, name, type: 'expense', icon: '·', sortOrder: index + 1, isActive: true,
    }))
    repo.categories.mockResolvedValue(six)
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined)
    try {
      const { wrapper } = await mountSheet()
      scrollIntoView.mockClear()
      const toggle = wrapper.get('.cl-cat-toggle')

      await toggle.trigger('click'); await nextTick(); await nextTick()
      expect(toggle.attributes('aria-expanded')).toBe('true')
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(toggle.element)
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' })

      await toggle.trigger('click'); await nextTick(); await nextTick()
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(scrollIntoView).toHaveBeenCalledTimes(2)
    } finally {
      scrollIntoView.mockRestore()
    }
  })

  it('分类按该收支类型的使用频率排序，打开期间多次交互不重新读取数据', async () => {
    const today = localDate();
    const six: Category[] = ['餐饮', '交通', '购物', '居住', '娱乐', '医疗'].map((name, index) => ({
      id: `expense-${index}`, name, type: 'expense', icon: '·', sortOrder: index + 1, isActive: true,
    }));
    const income: Category[] = ['工资', '奖金', '兼职', '理财', '其他收入'].map((name, index) => ({
      id: `income-${index}`, name, type: 'income', icon: '·', sortOrder: index + 1, isActive: true,
    }));
    repo.categories.mockResolvedValue([...six, ...income]);
    repo.list.mockResolvedValue([
      historyRow('', today, { categoryId: 'expense-5', type: 'expense' }),
      historyRow('', today, { categoryId: 'expense-5', type: 'expense' }),
      historyRow('', today, { categoryId: 'expense-4', type: 'expense' }),
      historyRow('', '2000-01-01', { categoryId: 'expense-3', type: 'expense' }),
      historyRow('', today, { categoryId: 'income-2', type: 'income' }),
      historyRow('', today, { categoryId: 'income-1', type: 'income' }),
      historyRow('', today, { categoryId: 'income-1', type: 'income' }),
    ]);
    const { wrapper } = await mountSheet();
    const tileNames = () => wrapper.findAll('.cl-cat-tile small').map(item => item.text());

    // 新单当前选中的「餐饮」固定在首位；其后是最近 90 天次数降序的医疗、娱乐，再按最近使用时间排居住。
    expect(tileNames()).toEqual(['餐饮', '医疗', '娱乐', '居住']);
    await wrapper.get('.cl-cat-toggle').trigger('click');
    expect(tileNames()).toEqual(['餐饮', '医疗', '娱乐', '居住', '交通', '购物']);

    const incomeButton = wrapper.findAll('.cl-segment button').find(item => item.text() === '收入')!;
    await incomeButton.trigger('click');
    // 收入单独排序；当前默认工资固定在首位，其后奖金（2 次）优先于兼职（1 次）。
    expect(tileNames()).toEqual(['工资', '奖金', '兼职', '理财']);
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('false');
    const expenseButton = wrapper.findAll('.cl-segment button').find(item => item.text() === '支出')!;
    await expenseButton.trigger('click');
    expect(tileNames()).toEqual(['餐饮', '医疗', '娱乐', '居住']);
    expect(repo.list).toHaveBeenCalledTimes(1);
  });

  it('排行只在打开时计算一次：同次打开保持快照，下次打开读取更新后的真实账单', async () => {
    const today = localDate();
    const six: Category[] = ['餐饮', '交通', '购物', '居住', '娱乐', '医疗'].map((name, index) => ({
      id: `expense-${index}`, name, type: 'expense', icon: '·', sortOrder: index + 1, isActive: true,
    }));
    repo.categories.mockResolvedValue(six);
    const repeat = (categoryId: string, count: number, tag: string) => Array.from({ length: count }, (_, i) => historyRow('', today, { id: `${tag}-${i}`, categoryId }));
    repo.list.mockResolvedValue([...repeat('expense-5', 5, 'old-e5'), ...repeat('expense-4', 4, 'old-e4'), ...repeat('expense-3', 3, 'old-e3')]);
    const first = await mountSheet();
    const firstNames = () => first.wrapper.findAll('.cl-cat-tile small').map(item => item.text());
    expect(firstNames()).toEqual(['餐饮', '医疗', '娱乐', '居住']);

    repo.list.mockResolvedValue([...repeat('expense-2', 5, 'new-e2'), ...repeat('expense-1', 4, 'new-e1'), ...repeat('expense-4', 3, 'new-e4')]);
    await nextTick();
    expect(firstNames()).toEqual(['餐饮', '医疗', '娱乐', '居住']);
    expect(repo.list).toHaveBeenCalledTimes(1);

    await first.wrapper.unmount();
    const second = await mountSheet();
    expect(second.wrapper.findAll('.cl-cat-tile small').map(item => item.text())).toEqual(['餐饮', '购物', '交通', '娱乐']);
    expect(repo.list).toHaveBeenCalledTimes(2);
  });

  it('编辑旧账单时当前分类不在 Top 4 也优先展示；非启用旧分类占位仍保留', async () => {
    const today = localDate();
    const six: Category[] = ['餐饮', '交通', '购物', '居住', '娱乐', '医疗'].map((name, index) => ({
      id: `expense-${index}`, name, type: 'expense', icon: '·', sortOrder: index + 1, isActive: true,
    }));
    const retired: Category = { id: 'expense-9', name: '旧分类', type: 'expense', icon: '旧', sortOrder: 9, isActive: false };
    repo.categories.mockResolvedValue([...six, retired]);
    repo.list.mockResolvedValue([
      ...Array.from({ length: 5 }, (_, index) => historyRow('', today, { id: `h-e5-${index}`, categoryId: 'expense-5' })),
      historyRow('', today, { id: 'h-e4', categoryId: 'expense-4' }),
      historyRow('', today, { id: 'h-e3', categoryId: 'expense-3' }),
      historyRow('', today, { id: 'h-e2', categoryId: 'expense-2' }),
    ]);
    repo.get.mockResolvedValue({ ...ROW, categoryId: 'expense-1', date: today });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });
    const tileNames = () => wrapper.findAll('.cl-cat-tile small').map(item => item.text());

    expect(tileNames()).toEqual(['交通', '医疗', '购物', '居住']);
    expect(wrapper.get('.cl-cat-tile--chosen small').text()).toBe('交通');
    await wrapper.get('.cl-cat-toggle').trigger('click');
    expect(tileNames()).toEqual(['交通', '医疗', '购物', '居住', '娱乐', '餐饮']);

    await wrapper.unmount();
    repo.get.mockResolvedValue({ ...ROW, categoryId: 'expense-9', date: today });
    const again = await mountSheet({ editingId: 'tx-1' });
    expect(again.wrapper.findAll('.cl-cat-tile')).toHaveLength(4);
    expect(again.wrapper.findAll('.cl-cat-tile small').map(item => item.text())).toEqual(['旧分类', '医疗', '购物', '居住']);
    expect(again.wrapper.get('.cl-cat-tile--chosen').text()).toContain('旧分类');
    expect(again.wrapper.get('.cl-cat-tile--chosen').text()).toContain('已停用');
    // 停用分类占掉一个预览格，收起时只统计尚未展示的启用分类。
    expect(again.wrapper.get('.cl-cat-toggle-meta').text()).toBe('还有 3 个');
    await again.wrapper.get('.cl-cat-toggle').trigger('click');
    // 展开后的「全部 N 个」要包含已显示在网格里的停用占位，不能 7 个磁贴却写 6 个。
    expect(again.wrapper.findAll('.cl-cat-tile')).toHaveLength(7);
    expect(again.wrapper.get('.cl-cat-toggle-meta').text()).toBe('已显示全部 7 个');
  });
});
