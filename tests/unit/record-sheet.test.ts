// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import RecordSheet from '../../src/components/RecordSheet.vue'
import { localDate, localTime } from '../../src/domain/date'
import type { Category, Transaction } from '../../src/domain/types'
import { hasDirtyDrafts, requestApplicationUpdate } from '../../src/services/ledger-sync'

const sound = vi.hoisted(() => vi.fn())
vi.mock('../../src/services/record-sound', () => ({ playRecordSound: sound, unlockRecordAudio: vi.fn() }))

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

function amountInput(wrapper: Wrapper) {
  return wrapper.get<HTMLInputElement>('input.cl-amount-input');
}

/* Phase 2.1.3：手势入口由 App 的常驻预挂载 RecordSheet 暴露；测试同样在调用后立即断言（不先 await）。 */
function callOpenFromGesture(wrapper: Wrapper, options: { editingId?: string; refundId?: string; initialDate?: string } = {}) {
  const vm = wrapper.vm as unknown as { openFromGesture?: (value?: { editingId?: string; refundId?: string; initialDate?: string }) => boolean };
  if (typeof vm.openFromGesture !== 'function') throw new Error('RecordSheet.openFromGesture 尚未实现');
  return vm.openFromGesture(options);
}

async function setAmount(wrapper: Wrapper, value: string) {
  await amountInput(wrapper).setValue(value);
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
    sound.mockClear()
    repo.save.mockReset().mockResolvedValue(undefined);
    repo.remove.mockReset().mockResolvedValue(undefined);
    repo.list.mockReset().mockResolvedValue([]);
  });

  afterEach(() => {
    for (const wrapper of wrappers) wrapper.unmount();
    wrappers = [];
    vi.useRealTimers();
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

  it('常驻面板展开分类后取消，再次记账恢复常用分类并复用金额输入框', async () => {
    repo.categories.mockResolvedValue(
      ['餐饮', '交通', '购物', '居住', '娱乐', '医疗'].map((name, index) => ({
        ...CATEGORIES[0]!, id: `expense-${index}`, name, sortOrder: index,
      })),
    );
    const { wrapper } = await mountSheet({ latent: true });
    const input = amountInput(wrapper).element;
    expect(callOpenFromGesture(wrapper)).toBe(true);
    await settle();
    const count = wrapper.findAll('.cl-cat-tile').length;
    await wrapper.get('.cl-cat-toggle').trigger('click');
    expect(wrapper.findAll('.cl-cat-tile')).toHaveLength(6);
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await settle();
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined();

    expect(callOpenFromGesture(wrapper)).toBe(true);
    expect(document.activeElement).toBe(input);
    await settle();
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('false');
    expect(wrapper.findAll('.cl-cat-tile')).toHaveLength(count);
  });

  it('常驻手势板跨午夜重开时刷新日期上限，仍允许选择当天日期', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 26, 23, 59) });
    const { wrapper } = await mountSheet({ latent: true });
    const date = wrapper.get('input[type=date]');
    expect(date.attributes('max')).toBe('2026-12-26');

    vi.setSystemTime(new Date(2026, 11, 27, 0, 1));
    expect(callOpenFromGesture(wrapper)).toBe(true);
    await nextTick();
    expect(date.attributes('max')).toBe('2026-12-27');
    expect(wrapper.get('.cl-field-value').text()).toContain('2026年12月27日');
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

  it('仅已保存的原支出可发起退款，自动填入余额，原生输入保留上限与全额退款', async () => {
    repo.get.mockResolvedValue(expense)
    refundRepo.forTransaction.mockResolvedValue([refund])
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    expect(wrapper.text()).toContain('剩余可退 ¥10.00')
    expect(buttonByText(wrapper, '收入').attributes('disabled')).toBeDefined()
    await wrapper.get('.cl-sheet-delete').trigger('click')
    expect(wrapper.text()).toContain('请先在退款明细')
    await buttonByText(wrapper, '记录退款').trigger('click')
    expect(amountInput(wrapper).element.value).toBe('10')
    expect(wrapper.find('.cl-segment').exists()).toBe(false)
    expect(wrapper.find('.cl-category-block').exists()).toBe(false)
    expect(wrapper.find('.cl-sheet-delete').exists()).toBe(false)
    expect(wrapper.get('input[type=date]').attributes('min')).toBe(expense.date)
    expect(wrapper.find('.cl-field-pair').exists()).toBe(false)
    expect(wrapper.find('input[aria-label="项目"]').exists()).toBe(false)
    await setAmount(wrapper, '20')
    expect(wrapper.text()).toContain('最多可退 ¥10.00')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await buttonByText(wrapper, '全部退款').trigger('click')
    expect(amountInput(wrapper).element.value).toBe('10')
    await setAmount(wrapper, '5')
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
    await setAmount(wrapper, '3')
    await wrapper.get('.cl-save-button').trigger('click')
    await wrapper.get('.cl-save-button').trigger('click')
    expect(refundRepo.save).toHaveBeenCalledTimes(1)
    fail(new Error('累计退款不能超过原账单金额'))
    await settle()
    expect(wrapper.get('.cl-form-banner').text()).toContain('累计退款不能超过')
    expect(amountInput(wrapper).element.value).toBe('3')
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
    expect(amountInput(wrapper).element.value).toBe('12.34');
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
    await setAmount(wrapper, '1');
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

    await setAmount(wrapper, '1');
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

    await setAmount(wrapper, '1');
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

    await setAmount(wrapper, '1');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();

    expect(sound).not.toHaveBeenCalled()
    expect(wrapper.get('.cl-inline-error').text()).toContain('保存失败：写入失败');
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    expect(router.currentRoute.value.fullPath).toBe('/record');
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined();
  });

  it('保存中：按钮显示保存中…，取消不能关闭 Sheet', async () => {
    let resolveSave: (value?: unknown) => void = () => undefined;
    repo.save.mockImplementation(() => new Promise((resolve) => { resolveSave = resolve; }));
    const { wrapper, router } = await mountSheet();

    await setAmount(wrapper, '1');
    await wrapper.get('.cl-save-button').trigger('click');
    await nextTick();
    expect(sound).not.toHaveBeenCalled()
    expect(wrapper.get('.cl-save-button').text()).toBe('保存中…');

    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    expect(router.currentRoute.value.fullPath).toBe('/record');

    resolveSave(undefined);
    await settle();
    expect(sound).toHaveBeenCalledExactlyOnceWith('save')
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

    await setAmount(wrapper, '1');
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

  it('编辑态账单不存在：错误卡 + 无保存按钮，可返回账本', async () => {
    const { wrapper, router } = await mountSheet({ editingId: 'missing' });

    expect(wrapper.get('.cl-sheet-error').text()).toContain('账单不存在或已被删除');
    expect(wrapper.find('.cl-amount-input').exists()).toBe(false);
    expect(wrapper.find('.cl-save-button').exists()).toBe(false);
    await buttonByText(wrapper, '返回账本').trigger('click');
    await settle();
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('原生键盘弹起：无自定义键区、保存按钮仍在、Sheet 带上键盘 inset', async () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 400, offsetTop: 0, addEventListener: () => undefined, removeEventListener: () => undefined },
    });
    const { wrapper } = await mountSheet();

    expect(wrapper.get('dialog').classes()).toContain('cl-sheet--keyboard');
    expect((wrapper.get('dialog').element as HTMLElement).style.getPropertyValue('--cl-sheet-kb')).not.toBe('');
    expect(wrapper.find('.cl-keypad').exists()).toBe(false);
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

  it('空项目输入框聚焦时显示单行最多 3 个历史项目：常用优先、最近补齐、不重复', async () => {
    repo.list.mockResolvedValue([
      historyRow('Subway', '2026-11-01'),
      historyRow('Subway', '2026-11-01'),
      historyRow('Subway', '2026-11-01'),
      historyRow('Coffee', '2026-11-02'),
      historyRow('Coffee', '2026-11-02'),
      historyRow('Lunch', '2026-11-03'),
      historyRow('早餐', '2026-11-04'),
      historyRow('午间小馆', '2026-11-05'),
    ]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');

    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);
    await input.trigger('focus');
    await nextTick();

    expect(wrapper.findAll('.cl-project-tag')).toHaveLength(3);
    expect(wrapper.find('.cl-project-suggestions').classes()).toContain('cl-project-suggestions');
    expect(wrapper.findAll('.cl-suggestion-label')).toEqual([]);
    expect(wrapper.findAll('.cl-suggestion-group')).toEqual([]);
    const names = wrapper.findAll('.cl-project-tag span').map(item => item.text());
    expect(names).toEqual(['Subway', 'Coffee', '午间小馆']);
  });

  it('空项目聚焦时常用与最近两组合并去重，最多显示 3 个', async () => {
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

    const tags = wrapper.findAll('.cl-project-tag span').map(item => item.text());
    expect(tags).toEqual(['Zeta', 'Epsilon', 'Delta']);
    expect(wrapper.findAll('.cl-suggestion-label')).toEqual([]);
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

  it('搜索状态最多显示 3 个匹配项目，排序保持现有规则', async () => {
    repo.list.mockResolvedValue([
      historyRow('Alpha', '2026-11-01'),
      historyRow('Alpine', '2026-11-02'),
      historyRow('Album', '2026-11-03'),
      historyRow('Alps', '2026-11-04'),
      historyRow('Alias', '2026-11-05'),
    ]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');
    await input.trigger('focus');
    await input.setValue('al');
    await nextTick();

    expect(wrapper.findAll('.cl-project-tag')).toHaveLength(3);
    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toEqual(['Album', 'Alias', 'Alpha']);
  });

  it('pointerdown 历史标签不失焦，pointerup 后推荐仍在，延迟到达的 click 可以选中项目', async () => {
    repo.list.mockResolvedValue([
      historyRow('Subway', '2026-11-01'),
      historyRow('Subway', '2026-11-02'),
      historyRow('Coffee', '2026-11-03'),
    ]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get<HTMLInputElement>('input[aria-label="项目"]');
    input.element.focus();
    await nextTick();
    const tag = wrapper.findAll<HTMLButtonElement>('.cl-project-tag')[0].element;
    expect(wrapper.findAll('.cl-project-tag')).toHaveLength(2);
    // Vue 的 invoker 会跳过与刚挂载监听器同一毫秒的事件；等时钟推进后再派发，模拟真实点击间隔。
    await new Promise((resolve) => setTimeout(resolve, 5));

    const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0 });
    tag.dispatchEvent(down);
    await nextTick();
    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input.element);
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true);

    tag.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, button: 0 }));
    await new Promise((resolve) => setTimeout(resolve, 10));
    await nextTick();
    expect(document.activeElement).toBe(input.element);
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true);

    // iOS 触摸 click 可能晚于 pointerup 与释放布局的 0ms 定时器到达。
    tag.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await nextTick();
    expect(input.element.value).toBe('Subway');
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);
    expect(document.activeElement).toBe(input.element);

    input.element.blur();
    await nextTick();
    input.element.focus();
    await nextTick();
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true);
  });

  it('推荐显示时点击其他非输入区域仍会收起键盘并隐藏推荐', async () => {
    repo.list.mockResolvedValue([historyRow('Subway', '2026-11-01')]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get<HTMLInputElement>('input[aria-label="项目"]');
    input.element.focus();
    await nextTick();
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(true);

    wrapper.get('.cl-amount-hero').element.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0 }),
    );
    await nextTick();
    expect((document.activeElement as HTMLElement).matches('input')).toBe(false);
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);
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
    repo.list.mockResolvedValue([historyRow('新项目', '2026-11-01')]);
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

  it('搜索不到历史项目时不显示空白推荐面板，仍可直接输入新项目并保存', async () => {
    repo.list.mockResolvedValue([historyRow('Subway', '2026-11-01')]);
    const { wrapper } = await mountSheet();
    const input = wrapper.get('input[aria-label="项目"]');
    await input.trigger('focus');
    await input.setValue('  我的新项目  ');
    await nextTick();
    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false);
    expect((input.element as HTMLInputElement).value).toBe('  我的新项目  ');

    await setAmount(wrapper, '1');
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(repo.save.mock.calls[0][0]).toMatchObject({ project: '我的新项目', amount: 100 });
  });

  it('分类默认只展示一行常用 5 个；展开全部后选中分类会自动收起并保留选中项', async () => {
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
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住', '娱乐']);
    expect(toggle.text()).toContain('展开全部');
    expect(toggleMeta()).toBe('还有 1 个');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(toggle.classes()).not.toContain('cl-cat-toggle--expanded');
    expect(wrapper.get('.cl-cat-toggle-chevron').attributes('aria-hidden')).toBe('true');

    await wrapper.findAll('.cl-cat-tile')[1]!.trigger('click');
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住', '娱乐']);
    expect(wrapper.get('.cl-cat-tile--chosen small').text()).toBe('交通');
    await toggle.trigger('click');
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住', '娱乐', '医疗']);
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('true');
    expect(wrapper.get('.cl-cat-toggle').classes()).toContain('cl-cat-toggle--expanded');
    expect(toggleMeta()).toBe('已显示全部 6 个');

    await wrapper.findAll('.cl-cat-tile').find(item => item.text().includes('医疗'))!.trigger('click');
    expect(tileNames()).toEqual(['餐饮', '交通', '购物', '居住', '医疗']);
    expect(wrapper.get('.cl-cat-tile--chosen small').text()).toBe('医疗');
    expect(wrapper.get('.cl-cat-toggle').attributes('aria-expanded')).toBe('false');
    expect(wrapper.get('.cl-cat-toggle').text()).toContain('展开全部');
    expect(toggleMeta()).toBe('还有 1 个');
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

    // 不因选中餐饮重排，优先展示最近 90 天次数降序的医疗、娱乐，再按最近使用时间排居住。
    expect(tileNames()).toEqual(['医疗', '娱乐', '居住', '餐饮', '交通']);
    await wrapper.get('.cl-cat-toggle').trigger('click');
    expect(tileNames()).toEqual(['医疗', '娱乐', '居住', '餐饮', '交通', '购物']);

    const incomeButton = wrapper.findAll('.cl-segment button').find(item => item.text() === '收入')!;
    await incomeButton.trigger('click');
    // 收入单独排序；奖金（2 次）优先于兼职（1 次）。
    expect(tileNames()).toEqual(['奖金', '兼职', '工资', '理财', '其他收入']);
    expect(wrapper.find('.cl-cat-toggle').exists()).toBe(false);
    const expenseButton = wrapper.findAll('.cl-segment button').find(item => item.text() === '支出')!;
    await expenseButton.trigger('click');
    expect(tileNames()).toEqual(['医疗', '娱乐', '居住', '餐饮', '交通']);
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
    expect(firstNames()).toEqual(['医疗', '娱乐', '居住', '餐饮', '交通']);

    repo.list.mockResolvedValue([...repeat('expense-2', 5, 'new-e2'), ...repeat('expense-1', 4, 'new-e1'), ...repeat('expense-4', 3, 'new-e4')]);
    await nextTick();
    expect(firstNames()).toEqual(['医疗', '娱乐', '居住', '餐饮', '交通']);
    expect(repo.list).toHaveBeenCalledTimes(1);

    await first.wrapper.unmount();
    const second = await mountSheet();
    expect(second.wrapper.findAll('.cl-cat-tile small').map(item => item.text())).toEqual(['购物', '交通', '娱乐', '餐饮', '居住']);
    expect(repo.list).toHaveBeenCalledTimes(2);
  });

  it('编辑旧账单时当前分类不在 Top 5 也优先展示；非启用旧分类占位仍保留', async () => {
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

    expect(tileNames()).toEqual(['医疗', '购物', '居住', '娱乐', '交通']);
    expect(wrapper.get('.cl-cat-tile--chosen small').text()).toBe('交通');
    await wrapper.get('.cl-cat-toggle').trigger('click');
    expect(tileNames()).toEqual(['医疗', '购物', '居住', '娱乐', '餐饮', '交通']);

    await wrapper.unmount();
    repo.get.mockResolvedValue({ ...ROW, categoryId: 'expense-9', date: today });
    const again = await mountSheet({ editingId: 'tx-1' });
    expect(again.wrapper.findAll('.cl-cat-tile')).toHaveLength(5);
    expect(again.wrapper.findAll('.cl-cat-tile small').map(item => item.text())).toEqual(['旧分类', '医疗', '购物', '居住', '娱乐']);
    expect(again.wrapper.get('.cl-cat-tile--chosen').text()).toContain('旧分类');
    expect(again.wrapper.get('.cl-cat-tile--chosen').text()).toContain('已停用');
    // 停用分类占掉一个预览格，收起时只统计尚未展示的启用分类。
    expect(again.wrapper.get('.cl-cat-toggle-meta').text()).toBe('还有 2 个');
    await again.wrapper.get('.cl-cat-toggle').trigger('click');
    // 展开后的「全部 N 个」要包含已显示在网格里的停用占位，不能 7 个磁贴却写 6 个。
    expect(again.wrapper.findAll('.cl-cat-tile')).toHaveLength(7);
    expect(again.wrapper.get('.cl-cat-toggle-meta').text()).toBe('已显示全部 7 个');
  });

  it('原生金额输入：type=text + inputmode=decimal，支持本地小数分隔符、退格、精度与整数分保存', async () => {
    const { wrapper } = await mountSheet()
    const input = amountInput(wrapper)
    expect(input.attributes('type')).toBe('text')
    expect(input.attributes('inputmode')).toBe('decimal')
    expect(input.attributes('autocomplete')).toBe('off')
    expect(input.attributes('enterkeyhint')).toBe('done')

    await input.setValue('12,5')
    expect(input.element.value).toBe('12.5')
    await input.setValue('12.345')
    expect(input.element.value).toBe('12.34')
    await input.setValue('12.3')
    await input.setValue('12.')
    expect(input.element.value).toBe('12.')
    await input.setValue('1234567890')
    expect(input.element.value).toBe('123456789')
    await input.setValue('12,34')
    expect(input.element.value).toBe('12.34')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined()
    await wrapper.get('.cl-save-button').trigger('click')
    await settle()
    expect(repo.save.mock.calls[0][0]).toMatchObject({ amount: 1234, type: 'expense' })
  })

  it('原生金额输入 0 与非法文本：错误/禁用/归一化，不进入小数精度错误', async () => {
    const { wrapper } = await mountSheet()
    const input = amountInput(wrapper)
    await input.setValue('0')
    expect(input.element.value).toBe('0')
    expect(wrapper.text()).toContain('金额必须大于 0')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await input.setValue('abc')
    expect(input.element.value).toBe('')
    expect(wrapper.text()).not.toContain('金额必须大于 0')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeDefined()
    await input.setValue('1.239')
    expect(input.element.value).toBe('1.23')
    expect(wrapper.text()).not.toContain('金额格式不正确')
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined()
  })

  it('项目与备注是原生文字输入，中文 composition 事件不被拦截且候选上屏更新绑定', async () => {
    const { wrapper } = await mountSheet()
    const project = wrapper.get<HTMLInputElement>('input[aria-label="项目"]').element
    const note = wrapper.get<HTMLInputElement>('input[aria-label="备注"]').element
    project.focus(); await nextTick()
    const start = new CompositionEvent('compositionstart', { bubbles: true, cancelable: true, data: '' })
    const update = new CompositionEvent('compositionupdate', { bubbles: true, cancelable: true, data: 'wujian' })
    const enter = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter', isComposing: true })
    project.dispatchEvent(start)
    project.dispatchEvent(update)
    project.dispatchEvent(enter)
    expect(start.defaultPrevented).toBe(false)
    expect(update.defaultPrevented).toBe(false)
    expect(enter.defaultPrevented).toBe(false)
    project.value = 'wujian'
    project.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(project.value).toBe('wujian')
    project.value = '午间小馆'
    project.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '午间小馆' }))
    project.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(project.value).toBe('午间小馆')
    expect(project.maxLength).toBe(60)
    note.focus(); await nextTick()
    expect(document.activeElement).toBe(note)
    note.value = '周末 · 咖啡'
    note.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(note.value).toBe('周末 · 咖啡')
    expect(note.maxLength).toBe(100)
    expect(wrapper.find('.cl-keypad').exists()).toBe(false)
  })

  it('金额/项目/备注原生焦点依次切换；点击非输入区域收起键盘，点输入区域保持焦点', async () => {
    const { wrapper } = await mountSheet()
    const amount = amountInput(wrapper).element
    const project = wrapper.get<HTMLInputElement>('input[aria-label="项目"]').element
    const note = wrapper.get<HTMLInputElement>('input[aria-label="备注"]').element
    amount.focus(); await nextTick(); expect(document.activeElement).toBe(amount)
    project.focus(); await nextTick(); expect(document.activeElement).toBe(project)
    note.focus(); await nextTick(); expect(document.activeElement).toBe(note)
    const down = () => new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0 })
    wrapper.get('.cl-amount-hero').element.dispatchEvent(down()); await nextTick()
    expect((document.activeElement as HTMLElement).matches('input')).toBe(false)
    amount.focus(); await nextTick()
    amount.dispatchEvent(down()); await nextTick()
    expect(document.activeElement).toBe(amount)
    wrapper.get('.cl-cat-tile').element.dispatchEvent(down()); await nextTick()
    expect(document.activeElement).toBe(amount)
  })

  it('键盘已打开时金额→项目→备注切换，新活动输入会再次滚入视野', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 })
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    const { wrapper } = await mountSheet()
    expect(wrapper.get('dialog').classes()).toContain('cl-sheet--keyboard')
    const fields = [
      amountInput(wrapper).element,
      wrapper.get<HTMLInputElement>('input[aria-label="项目"]').element,
      wrapper.get<HTMLInputElement>('input[aria-label="备注"]').element,
    ]
    // Phase 2.1.1 起打开后金额已自动聚焦；先回到非输入态，再逐项验证切换会重新滚动。
    fields[0].blur()
    await nextTick()
    const spies = fields.map((field) => {
      const fn = vi.fn()
      Object.defineProperty(field, 'scrollIntoView', { configurable: true, value: fn })
      return fn
    })
    for (let index = 0; index < fields.length; index += 1) {
      fields[index].focus()
      await flushPromises()
      await nextTick()
      expect(spies[index]).toHaveBeenCalledTimes(1)
      expect(spies[index].mock.calls[0]?.[0]).toMatchObject({ block: 'center' })
    }
  })

  it('打开记账弹窗后金额输入自动获得焦点，activeElement 一致且无需再次点击即可直接输入', async () => {
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus')
    try {
      const { wrapper } = await mountSheet()
      await settle()
      const input = amountInput(wrapper).element as HTMLInputElement
      await nextTick()
      expect(document.activeElement).toBe(input)
      expect(document.activeElement).not.toBe(wrapper.get('.cl-sheet-panel').element)
      expect(input.type).toBe('text')
      expect(input.getAttribute('inputmode')).toBe('decimal')
      expect(input.getAttribute('enterkeyhint')).toBe('done')
      expect(input.getAttribute('aria-label')).toBe('金额')
      expect(input.disabled).toBe(false)
      const amountFocusCalls = () => focus.mock.contexts.filter((context) => context === input).length
      expect(amountFocusCalls()).toBe(1)
      // 焦点已经在真实金额输入上：直接模拟键盘输入，不额外 focus / click。
      input.value = '12,5'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect(input.value).toBe('12.5')
      expect(document.activeElement).toBe(input)
      // 不靠定时器反复抢焦点：稍后仍是同一焦点，且聚焦调用次数没有增加。
      await new Promise((resolve) => setTimeout(resolve, 80))
      await flushPromises()
      await nextTick()
      expect(amountFocusCalls()).toBe(1)
      expect(document.activeElement).toBe(input)
    } finally {
      focus.mockRestore()
    }
  })

  it('金额输入挂载前不抢焦点；异步数据完成后才单次聚焦真实金额输入', async () => {
    let releaseCategories!: (value: Category[]) => void
    repo.categories.mockReturnValueOnce(new Promise<Category[]>((resolve) => { releaseCategories = resolve }))
    const { wrapper } = await mountSheet()
    await nextTick()
    expect(wrapper.find('.cl-sheet-skeleton').exists()).toBe(true)
    expect(wrapper.find('.cl-amount-input').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('.cl-sheet-panel').element)
    releaseCategories(CATEGORIES.map((item) => ({ ...item })))
    await settle()
    const input = amountInput(wrapper).element as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(document.activeElement).toBe(amountInput(wrapper).element)
  })

  it('编辑账单打开后自动聚焦金额输入，回填值保持焦点可直接改写', async () => {
    repo.get.mockResolvedValue({ ...ROW })
    const { wrapper } = await mountSheet({ editingId: ROW.id })
    await settle()
    const input = amountInput(wrapper).element as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('12.34')
    expect(input.getAttribute('aria-label')).toBe('金额')
    expect(input.getAttribute('inputmode')).toBe('decimal')
    input.value = '40,5'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(input.value).toBe('40.5')
    expect(document.activeElement).toBe(input)
  })

  it('直接打开编辑退款时同样自动聚焦退款金额输入', async () => {
    const expense = { ...ROW, date: '2023-12-01', project: '通勤' }
    repo.get.mockResolvedValue(expense)
    refundRepo.forTransaction.mockResolvedValue([
      { id: 'r', transactionId: ROW.id, amount: 234, date: '2024-01-01', note: '差价', createdAt: 1, updatedAt: 1 },
    ])
    const { wrapper } = await mountSheet({ editingId: ROW.id, refundId: 'r' })
    await settle()
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑退款')
    const input = amountInput(wrapper).element as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('2.34')
    expect(input.getAttribute('aria-label')).toBe('退款金额')
  })

  it('选日新建同步聚焦，异步准备后仍保留日期', async () => {
    const { wrapper } = await mountSheet({ latent: true });
    expect(callOpenFromGesture(wrapper, { initialDate: '2020-02-29' })).toBe(true);
    expect(document.activeElement).toBe(amountInput(wrapper).element);
    await settle();
    expect((wrapper.get('input[type="date"]').element as HTMLInputElement).value).toBe('2020-02-29');
  });

  it('手势打开：隐藏态金额 input 已挂载；openFromGesture 在同一调用栈先 showModal/focus，不等待异步数据', async () => {
    let releaseCategories!: (value: Category[]) => void;
    let releaseList!: (value: Transaction[]) => void;
    repo.categories.mockReturnValueOnce(new Promise<Category[]>((resolve) => { releaseCategories = resolve; }));
    repo.list.mockReturnValueOnce(new Promise<Transaction[]>((resolve) => { releaseList = resolve; }));
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');
    try {
      const { wrapper } = await mountSheet({ latent: true });
      const dialog = wrapper.get('dialog').element;
      const input = amountInput(wrapper).element as HTMLInputElement;
      expect(dialog.hasAttribute('open')).toBe(false);
      expect(document.activeElement).not.toBe(input);
      expect(wrapper.find('.cl-sheet-skeleton').exists()).toBe(false);

      const opened = callOpenFromGesture(wrapper);
      // 关键：下面这些断言发生在第一次 await 之前，证明不是异步 load() 完成后再 focus。
      expect(opened).toBe(true);
      expect(dialog.hasAttribute('open')).toBe(true);
      expect(document.activeElement).toBe(input);
      expect(input.disabled).toBe(false);
      expect(focus.mock.contexts.filter((context) => context === input)).toHaveLength(1);
      expect(wrapper.find('.cl-sheet-skeleton').exists()).toBe(false);
      expect(wrapper.findAll('.cl-cat-tile')).toHaveLength(0);

      // 数据还没回来就可直接键入；异步回来后只更新分类/推荐，不重建 input、不丢焦点或已输入金额。
      input.value = '12,5';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await nextTick();
      expect(input.value).toBe('12.5');
      releaseCategories(CATEGORIES.map((item) => ({ ...item })));
      releaseList([]);
      await settle();
      expect(amountInput(wrapper).element).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('12.5');
      expect(wrapper.findAll('.cl-cat-tile').length).toBeGreaterThan(0);
      expect(focus.mock.contexts.filter((context) => context === input)).toHaveLength(1);
    } finally {
      focus.mockRestore();
    }
  });

  it('编辑手势：数据回来前已有可见金额输入并同步聚焦；回填 12.34 后仍是同一 input 且只 focus 一次', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');
    try {
      const { wrapper } = await mountSheet({ latent: true });
      const input = amountInput(wrapper).element as HTMLInputElement;
      const opened = callOpenFromGesture(wrapper, { editingId: ROW.id });
      expect(opened).toBe(true);
      expect(document.activeElement).toBe(input);
      expect(focus.mock.contexts.filter((context) => context === input)).toHaveLength(1);

      await settle();
      expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
      expect(amountInput(wrapper).element).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('12.34');
      expect(focus.mock.contexts.filter((context) => context === input)).toHaveLength(1);
    } finally {
      focus.mockRestore();
    }
  });

  it('退款编辑手势：退款草稿异步生成也不换掉金额 input，焦点与 2.34 回填保持', async () => {
    repo.get.mockResolvedValue({ ...ROW, date: '2023-12-01', project: '通勤' });
    refundRepo.forTransaction.mockResolvedValue([
      { id: 'r', transactionId: ROW.id, amount: 234, date: '2024-01-01', note: '差价', createdAt: 1, updatedAt: 1 },
    ]);
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus');
    try {
      const { wrapper } = await mountSheet({ latent: true });
      const input = amountInput(wrapper).element as HTMLInputElement;
      expect(callOpenFromGesture(wrapper, { editingId: ROW.id, refundId: 'r' })).toBe(true);
      expect(document.activeElement).toBe(input);
      await settle();
      expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑退款');
      expect(amountInput(wrapper).element).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('2.34');
      expect(input.getAttribute('aria-label')).toBe('退款金额');
      expect(focus.mock.contexts.filter((context) => context === input)).toHaveLength(1);
    } finally {
      focus.mockRestore();
    }
  });

  it('金额块是用户手势兜底热区：点 ¥ 或数字周围空白会直接聚焦金额输入，不触发 blur', async () => {
    const { wrapper } = await mountSheet()
    await settle()
    const amount = amountInput(wrapper).element as HTMLInputElement
    const note = wrapper.get<HTMLInputElement>('input[aria-label="备注"]').element
    const targets = [wrapper.get('.cl-amount-value small').element, wrapper.get('.cl-amount-value').element]
    for (const target of targets) {
      note.focus()
      await nextTick()
      expect(document.activeElement).toBe(note)
      const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0 })
      target.dispatchEvent(down)
      await nextTick()
      expect(down.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(amount)
    }
  })

  it('latent 手势板保存或放弃关闭后不再被判为脏草稿，不阻断应用更新；重开新草稿才恢复保护', async () => {
    const { wrapper } = await mountSheet({ latent: true });
    expect(hasDirtyDrafts()).toBe(false);
    expect(callOpenFromGesture(wrapper)).toBe(true);
    await settle();
    await setAmount(wrapper, '1');
    expect(hasDirtyDrafts()).toBe(true);

    await wrapper.get('.cl-save-button').trigger('click');
    await settle();
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(hasDirtyDrafts()).toBe(false);
    expect(await requestApplicationUpdate(1)).toBe(true);

    expect(callOpenFromGesture(wrapper)).toBe(true);
    await settle();
    await setAmount(wrapper, '2');
    expect(hasDirtyDrafts()).toBe(true);
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.find('.cl-discard-bar').exists()).toBe(true);
    await buttonByText(wrapper, '放弃').trigger('click');
    await settle();
    expect(hasDirtyDrafts()).toBe(false);
    expect(await requestApplicationUpdate(1)).toBe(true);
  });

  it('新手势在分类与历史加载前输入的金额保留并维持脏标记，取消会弹出放弃确认', async () => {
    let releaseCategories!: (value: Category[]) => void;
    let releaseList!: (value: Transaction[]) => void;
    repo.categories.mockReturnValueOnce(new Promise<Category[]>((resolve) => { releaseCategories = resolve; }));
    repo.list.mockReturnValueOnce(new Promise<Transaction[]>((resolve) => { releaseList = resolve; }));
    const { wrapper, router } = await mountSheet({ latent: true });
    expect(callOpenFromGesture(wrapper)).toBe(true);
    const input = amountInput(wrapper).element as HTMLInputElement;
    input.value = '12';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(input.value).toBe('12');

    releaseCategories(CATEGORIES.map((item) => ({ ...item })));
    releaseList([]);
    await settle();
    expect(amountInput(wrapper).element).toBe(input);
    expect(input.value).toBe('12');
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('餐饮');
    expect(hasDirtyDrafts()).toBe(true);

    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.find('.cl-discard-bar').exists()).toBe(true);
    expect(wrapper.get('.cl-discard-bar').text()).toContain('放弃这笔记录？');
    expect(wrapper.get('dialog').attributes('open')).toBeDefined();
    expect(input.value).toBe('12');
    await buttonByText(wrapper, '放弃').trigger('click');
    await settle();
    expect(repo.save).not.toHaveBeenCalled();
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('编辑手势在数据回来前输入的金额与项目不被回填覆盖，仍按原账单基线判脏', async () => {
    let releaseCategories!: (value: Category[]) => void;
    let releaseList!: (value: Transaction[]) => void;
    repo.categories.mockReturnValueOnce(new Promise<Category[]>((resolve) => { releaseCategories = resolve; }));
    repo.list.mockReturnValueOnce(new Promise<Transaction[]>((resolve) => { releaseList = resolve; }));
    repo.get.mockResolvedValue({ ...ROW, project: '原项目', note: '原备注' });
    const { wrapper } = await mountSheet({ latent: true });
    expect(callOpenFromGesture(wrapper, { editingId: ROW.id })).toBe(true);
    const input = amountInput(wrapper).element as HTMLInputElement;
    input.value = '99';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wrapper.get('input[aria-label="项目"]').setValue('早改项目');
    await nextTick();
    expect(input.value).toBe('99');

    releaseCategories(CATEGORIES.map((item) => ({ ...item })));
    releaseList([]);
    await settle();
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
    expect(amountInput(wrapper).element).toBe(input);
    expect(input.value).toBe('99');
    expect((wrapper.get('input[aria-label="项目"]').element as HTMLInputElement).value).toBe('早改项目');
    expect((wrapper.get('input[aria-label="备注"]').element as HTMLInputElement).value).toBe('原备注');
    expect(hasDirtyDrafts()).toBe(true);
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.find('.cl-discard-bar').exists()).toBe(true);
    expect(input.value).toBe('99');
  });

  it('退款编辑手势在数据回来前输入的金额保留，回填后退款草稿仍相对退款原值判脏', async () => {
    let releaseCategories!: (value: Category[]) => void;
    let releaseList!: (value: Transaction[]) => void;
    repo.categories.mockReturnValueOnce(new Promise<Category[]>((resolve) => { releaseCategories = resolve; }));
    repo.list.mockReturnValueOnce(new Promise<Transaction[]>((resolve) => { releaseList = resolve; }));
    repo.get.mockResolvedValue({ ...ROW, date: '2023-12-01', project: '通勤', note: '原账单备注' });
    refundRepo.forTransaction.mockResolvedValue([
      { id: 'r', transactionId: ROW.id, amount: 234, date: '2024-01-01', note: '退款原备注', createdAt: 1, updatedAt: 1 },
    ]);
    const { wrapper } = await mountSheet({ latent: true });
    expect(callOpenFromGesture(wrapper, { editingId: ROW.id, refundId: 'r' })).toBe(true);
    const input = amountInput(wrapper).element as HTMLInputElement;
    input.value = '99';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    releaseCategories(CATEGORIES.map((item) => ({ ...item })));
    releaseList([]);
    await settle();
    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑退款');
    expect(amountInput(wrapper).element).toBe(input);
    expect(input.value).toBe('99');
    expect(input.getAttribute('aria-label')).toBe('退款金额');
    expect((wrapper.get('input[aria-label="备注"]').element as HTMLInputElement).value).toBe('退款原备注');
    expect(hasDirtyDrafts()).toBe(true);
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await nextTick();
    expect(wrapper.find('.cl-discard-bar').exists()).toBe(true);
    expect(input.value).toBe('99');
  });

  it('手势板复用旧分类缓存后会刷新为仍启用的默认分类，避免保存已删除分类', async () => {
    const { wrapper } = await mountSheet({ latent: true });
    expect(callOpenFromGesture(wrapper)).toBe(true);
    await settle();
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('餐饮');
    await wrapper.get('.cl-sheet-cancel').trigger('click');
    await settle();

    repo.categories.mockResolvedValue([{ ...CATEGORIES[1] }, { ...CATEGORIES[2] }]);
    expect(callOpenFromGesture(wrapper)).toBe(true);
    await settle();
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('交通');
    await setAmount(wrapper, '1');
    expect(wrapper.get('.cl-save-button').attributes('disabled')).toBeUndefined();
    await wrapper.get('.cl-save-button').trigger('click');
    await settle();
    expect(repo.save.mock.calls.at(-1)?.[0]).toMatchObject({ categoryId: 'expense-1' });
  });

});
