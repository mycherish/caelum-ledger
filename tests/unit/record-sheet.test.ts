// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import RecordSheet from '../../src/components/RecordSheet.vue'
import { localDate } from '../../src/domain/date'
import type { Category, Transaction } from '../../src/domain/types'

const repo = vi.hoisted(() => ({
  categories: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}))

vi.mock('../../src/repositories/ledger', () => ({ ledgerRepository: repo }))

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
    repo.categories.mockReset().mockResolvedValue(CATEGORIES.map((item) => ({ ...item })));
    repo.get.mockReset().mockResolvedValue(undefined);
    repo.save.mockReset().mockResolvedValue(undefined);
    repo.remove.mockReset().mockResolvedValue(undefined);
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

  it('编辑态回填金额 / 分类 / 日期 / 备注，并显示删除入口', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper } = await mountSheet({ editingId: 'tx-1' });

    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
    expect(wrapper.get('.cl-amount-value').text()).toContain('12.34');
    expect(wrapper.get('.cl-cat-tile--chosen').text()).toContain('交通');
    expect((wrapper.get('input[type="date"]').element as HTMLInputElement).value).toBe('2026-12-01');
    expect((wrapper.get('input[type="text"]').element as HTMLInputElement).value).toBe('地铁 · 通勤');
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
    await wrapper.get('input[type="text"]').setValue('午饭 · 面馆');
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

    await wrapper.get('input[type="text"]').setValue('改过的备注');
    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    await deleteModeButton(wrapper, 0).trigger('click');
    await nextTick();

    expect(wrapper.get('.cl-sheet-title').text()).toBe('编辑账单');
    expect((wrapper.get('input[type="text"]').element as HTMLInputElement).value).toBe('改过的备注');
    expect(wrapper.get('.cl-sheet-delete').exists()).toBe(true);
  });

  it('确认删除：调用 remove(id) 后关闭并回到账本', async () => {
    repo.get.mockResolvedValue({ ...ROW });
    const { wrapper, router } = await mountSheet({ editingId: 'tx-1' });

    await wrapper.get('.cl-sheet-delete').trigger('click');
    await nextTick();
    await buttonByText(wrapper, '确认删除').trigger('click');
    await settle();

    expect(repo.remove).toHaveBeenCalledWith('tx-1');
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
});
