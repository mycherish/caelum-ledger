// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import BottomSheet from '../../src/components/BottomSheet.vue'

const locked = () => document.documentElement.classList.contains('cl-sheet-open')

function setup(props: Record<string, unknown> = {}) {
  return mount(BottomSheet, {
    // teleport=false：测试里让 dialog 留在 wrapper 内，便于断言；真实 Teleport 路径另有专门用例覆盖。
    props: { open: false, title: '记一笔', teleport: false, ...props },
    slots: { default: '<p>表单内容</p>', footer: '<button type="button">保存</button>' },
    attachTo: document.body,
  })
}

/** 真实 Teleport 场景（不 stub）：用于验证 dialog 挂到 body、不在账本滚动容器内。 */
function mountTeleported(props: Record<string, unknown> = {}) {
  return mount(BottomSheet, {
    props: { open: true, title: '记一笔', ...props },
    slots: { default: '<p>表单内容</p>', footer: '<button type="button">保存</button>' },
    attachTo: document.body,
  })
}

/** 控制 prefers-reduced-motion：默认 true，让既有用例的关闭是立即的（不额外等 320ms）。 */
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

describe('BottomSheet', () => {
  beforeEach(() => stubMotionPreferences(true))

  it('关闭状态下不打开 dialog、不锁背景滚动', () => {
    const wrapper = setup()
    const dialog = wrapper.get('dialog')

    expect(dialog.attributes('open')).toBeUndefined()
    expect(locked()).toBe(false)
    wrapper.unmount()
  })

  it('打开后进入 open 状态并锁住背景滚动，标题与 aria 关联正确', async () => {
    const wrapper = setup({ open: true })
    await nextTick()

    const dialog = wrapper.get('dialog')
    expect(dialog.attributes('open')).toBeDefined()
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(locked()).toBe(true)

    const title = wrapper.get('.cl-sheet-title')
    expect(title.text()).toBe('记一笔')
    expect(dialog.attributes('aria-labelledby')).toBe(title.attributes('id'))
    wrapper.unmount()
  })

  it('点取消发出 close(cancel) + update:modelValue(false)', async () => {
    const wrapper = setup({ open: true })
    await nextTick()

    await wrapper.get('.cl-sheet-cancel').trigger('click')
    expect(wrapper.emitted('close')?.[0]).toEqual(['cancel'])
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([false])
    wrapper.unmount()
  })

  it('form 变体点遮罩不关闭（防丢草稿），confirm 变体点遮罩关闭', async () => {
    const form = setup({ open: true })
    await nextTick()
    await form.get('dialog').trigger('click')
    expect(form.emitted('close')).toBeUndefined()
    form.unmount()

    const confirm = setup({ open: true, variant: 'confirm' })
    await nextTick()
    await confirm.get('dialog').trigger('click')
    expect(confirm.emitted('close')?.[0]).toEqual(['backdrop'])
    confirm.unmount()
  })

  it('Esc 走原生 cancel 事件发出 close(esc)，可被 closeOnEsc 关闭', async () => {
    const wrapper = setup({ open: true })
    await nextTick()
    await wrapper.get('dialog').trigger('cancel')
    expect(wrapper.emitted('close')?.[0]).toEqual(['esc'])
    wrapper.unmount()

    const lockedEsc = setup({ open: true, closeOnEsc: false })
    await nextTick()
    await lockedEsc.get('dialog').trigger('cancel')
    expect(lockedEsc.emitted('close')).toBeUndefined()
    lockedEsc.unmount()
  })

  it('busy 时取消 / Esc 都不关闭；解除后恢复', async () => {
    const wrapper = setup({ open: true, busy: true })
    await nextTick()

    await wrapper.get('.cl-sheet-cancel').trigger('click')
    await wrapper.get('dialog').trigger('cancel')
    expect(wrapper.emitted('close')).toBeUndefined()

    await wrapper.setProps({ busy: false })
    await wrapper.get('.cl-sheet-cancel').trigger('click')
    expect(wrapper.emitted('close')?.[0]).toEqual(['cancel'])
    wrapper.unmount()
  })

  it('initialFocus=cancel 时初始焦点落在取消按钮', async () => {
    const wrapper = setup({ open: true, initialFocus: 'cancel' })
    await nextTick()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('.cl-sheet-cancel').element)
    wrapper.unmount()
  })

  it('Modal 不再提供抓手与拖拽关闭：头部指针拖动不触发 close', async () => {
    const wrapper = setup({ open: true })
    await nextTick()

    expect(wrapper.find('.cl-sheet-grab').exists()).toBe(false)
    const head = wrapper.get('.cl-sheet-head').element
    head.dispatchEvent(new MouseEvent('pointerdown', { clientY: 100, bubbles: true }))
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 280 }))
    window.dispatchEvent(new MouseEvent('pointerup'))

    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })

  it('dialog 通过 Teleport 挂载到 body，脱离账本滚动容器（1.4.4a iOS 命中修复）', async () => {
    const wrapper = mountTeleported()
    await nextTick()

    const dialog = document.body.querySelector('dialog.cl-sheet')
    expect(dialog).toBeTruthy()
    expect(dialog?.parentElement).toBe(document.body)
    expect(dialog?.closest('.cl-scroll')).toBeNull()

    wrapper.unmount()
    expect(document.body.querySelector('dialog.cl-sheet')).toBeNull()
  })

  it('关闭时先进入 closing 状态，动画结束后关闭并只发一次 closed', async () => {
    stubMotionPreferences(false)
    const wrapper = setup({ open: true })
    await nextTick()

    await wrapper.setProps({ open: false })
    await nextTick()
    const dialog = wrapper.get('dialog')
    expect(dialog.classes()).toContain('cl-sheet--closing')
    expect(dialog.attributes('open')).toBeDefined()

    await new Promise((resolve) => setTimeout(resolve, 380))
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(wrapper.emitted('closed')).toHaveLength(1)
    expect(locked()).toBe(false)
    wrapper.unmount()
  })

  it('父组件把 open 改回 false 后关闭 dialog、解锁滚动并发出 closed', async () => {
    const wrapper = setup({ open: true })
    await nextTick()
    expect(locked()).toBe(true)

    await wrapper.setProps({ open: false })
    await nextTick()

    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(locked()).toBe(false)
    expect(wrapper.emitted('closed')).toHaveLength(1)
    wrapper.unmount()
  })

  it('减少动态效果时退场立即完成（不进入 closing 等待）', async () => {
    stubMotionPreferences(true)
    const wrapper = setup({ open: true })
    await nextTick()

    await wrapper.setProps({ open: false })
    await nextTick()

    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(wrapper.emitted('closed')).toHaveLength(1)
    wrapper.unmount()
  })

  it('openFromGesture 同步 showModal 与滚动锁，不排 nextTick 抢 panel 焦点', () => {
    const wrapper = setup({ open: false })
    const dialog = wrapper.get('dialog')
    expect(dialog.attributes('open')).toBeUndefined()
    expect(locked()).toBe(false)
    const vm = wrapper.vm as unknown as { openFromGesture?: () => boolean }
    expect(vm.openFromGesture).toBeTypeOf('function')
    expect(vm.openFromGesture!()).toBe(true)
    // 这些断言不 await：openFromGesture 返回前 dialog 已进入 top layer。
    expect(dialog.attributes('open')).toBeDefined()
    expect(locked()).toBe(true)
    expect(document.activeElement).not.toBe(wrapper.get('.cl-sheet-panel').element)
    expect(vm.openFromGesture!()).toBe(false)
    wrapper.unmount()
  })

  it('渲染 footer 插槽内容；卸载时不会把滚动锁留在 html 上', async () => {
    const wrapper = setup({ open: true })
    await nextTick()
    expect(wrapper.get('.cl-sheet-foot').text()).toBe('保存')

    wrapper.unmount()
    expect(locked()).toBe(false)
  })
})
