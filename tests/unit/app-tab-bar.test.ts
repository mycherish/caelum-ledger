// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppTabBar from '../../src/components/AppTabBar.vue'

const Blank = { render: () => h('div') }
const routes = [
  { path: '/', component: Blank },
  { path: '/statistics', component: Blank },
  { path: '/settings', component: Blank },
  { path: '/record', component: Blank, meta: { overlay: true } },
]

async function mountAt(path: string, props: Record<string, unknown> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AppTabBar, { props, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('AppTabBar', () => {
  it('渲染三个目的地与一个「记一笔」按钮', async () => {
    const wrapper = await mountAt('/')

    expect(wrapper.get('nav').attributes('aria-label')).toBe('主导航')
    expect(wrapper.findAll('a')).toHaveLength(3)
    expect(wrapper.findAll('.cl-tab').map((tab) => tab.text())).toEqual(['账本', '统计', '设置'])

    const fab = wrapper.get('.cl-fab')
    expect(fab.element.tagName).toBe('BUTTON')
    expect(fab.attributes('aria-label')).toBe('记一笔')
  })

  it('当前路由的 tab 有激活态与 aria-current，其余没有', async () => {
    const wrapper = await mountAt('/statistics')
    const tabs = wrapper.findAll('.cl-tab')

    expect(tabs[1].classes()).toContain('cl-tab--active')
    expect(tabs[1].attributes('aria-current')).toBe('page')
    expect(tabs[0].classes()).not.toContain('cl-tab--active')
    expect(tabs[2].classes()).not.toContain('cl-tab--active')
  })

  it('首页只在高亮「账本」，不会因为路径前缀误判', async () => {
    const wrapper = await mountAt('/')
    const tabs = wrapper.findAll('.cl-tab')

    expect(tabs[0].classes()).toContain('cl-tab--active')
    expect(tabs[1].classes()).not.toContain('cl-tab--active')
  })

  it('选中态不改变 DOM 结构（背景由 CSS 伪元素绘制，不加额外节点）', async () => {
    const wrapper = await mountAt('/statistics')

    for (const tab of wrapper.findAll('.cl-tab')) {
      expect(tab.element.children).toHaveLength(2)
    }
  })

  it('点击 FAB 只发出 add 事件，不自己跳路由', async () => {
    const wrapper = await mountAt('/')

    await wrapper.get('.cl-fab').trigger('click')
    expect(wrapper.emitted('add')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('空账本时隐藏 FAB，三个 tab 仍然可用', async () => {
    const wrapper = await mountAt('/', { showFab: false })

    expect(wrapper.find('.cl-fab').exists()).toBe(false)
    expect(wrapper.findAll('.cl-tab')).toHaveLength(3)
  })
})
