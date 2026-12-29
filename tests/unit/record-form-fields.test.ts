// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import RecordFormFields from '../../src/components/RecordFormFields.vue'
import type { ProjectSuggestion, ProjectSuggestionGroups } from '../../src/domain/project-suggestions'
import type { Category } from '../../src/domain/types'

const CATEGORIES: Category[] = [
  { id: 'expense-0', name: '餐饮', type: 'expense', icon: '餐', sortOrder: 1, isActive: true },
]

function suggestion(name: string, count = 1): ProjectSuggestion {
  return { name, count, lastDate: '2026-12-01', aliases: [] }
}

function groups(overrides: Partial<ProjectSuggestionGroups> = {}): ProjectSuggestionGroups {
  return { query: '', frequent: [], recent: [], matches: [], ...overrides }
}

let wrappers: Array<{ unmount: () => void }> = []

function mountFields(projectSuggestions: ProjectSuggestionGroups) {
  const wrapper = mount(RecordFormFields, {
    props: {
      type: 'expense',
      amount: '',
      amountError: '',
      categories: CATEGORIES,
      categoryId: 'expense-0',
      date: '2026-12-01',
      dateError: '',
      time: '',
      timeError: '',
      project: '',
      projectError: '',
      projectSuggestions,
      note: '',
    },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of wrappers) wrapper.unmount()
  wrappers = []
})

describe('RecordFormFields 项目推荐展示层', () => {
  it('空输入优先常用，不足 3 个用最近补齐并去重', async () => {
    const wrapper = mountFields(groups({
      frequent: [suggestion('Alpha', 5), suggestion('Beta', 3)],
      recent: [suggestion('Gamma'), suggestion('Alpha', 5), suggestion('Delta')],
    }))
    await wrapper.get('input[aria-label="项目"]').trigger('focus')
    await nextTick()

    expect(wrapper.findAll('.cl-project-tag')).toHaveLength(3)
    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(wrapper.find('.cl-suggestion-label').exists()).toBe(false)
    expect(wrapper.find('.cl-suggestion-group').exists()).toBe(false)
  })

  it('空输入常用超过 3 个时只展示频率最高的前 3 个', async () => {
    const wrapper = mountFields(groups({
      frequent: [suggestion('A'), suggestion('B'), suggestion('C'), suggestion('D'), suggestion('E')],
      recent: [suggestion('F')],
    }))
    await wrapper.get('input[aria-label="项目"]').trigger('focus')
    await nextTick()

    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toEqual(['A', 'B', 'C'])
  })

  it('搜索状态最多展示 3 个匹配项目并保持领域层顺序', async () => {
    const wrapper = mountFields(groups({
      query: 'al',
      matches: [suggestion('Alpha'), suggestion('Alpine'), suggestion('Album'), suggestion('Alps')],
    }))
    await wrapper.get('input[aria-label="项目"]').trigger('focus')
    await wrapper.get('input[aria-label="项目"]').setValue('al')
    await nextTick()

    expect(wrapper.findAll('.cl-project-tag span').map(item => item.text())).toEqual(['Alpha', 'Alpine', 'Album'])
  })

  it('没有匹配结果时不渲染空白推荐面板', async () => {
    const wrapper = mountFields(groups({ query: 'zzz', matches: [] }))
    const input = wrapper.get('input[aria-label="项目"]')
    await input.trigger('focus')
    await input.setValue('zzz')
    await nextTick()

    expect(wrapper.find('.cl-project-suggestions').exists()).toBe(false)
  })
})
