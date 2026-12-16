// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref, type Ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBirthdayVideoSource } from '../../src/composables/useBirthdayVideoSource'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function blob(text = 'video'): Blob { return new Blob([text], { type: 'video/mp4' }) }

function mountSource(active: Ref<boolean>, deps: { getVideo?: () => Promise<{ blob: Blob } | null | undefined>; createObjectURL?: (blob: Blob) => string; revokeObjectURL?: (url: string) => void } = {}) {
  let api!: ReturnType<typeof useBirthdayVideoSource>
  const wrapper = mount(defineComponent({
    setup() {
      api = useBirthdayVideoSource(active, {
        getVideo: deps.getVideo ?? (async () => null),
        createObjectURL: deps.createObjectURL ?? vi.fn(() => 'blob:default'),
        revokeObjectURL: deps.revokeObjectURL ?? vi.fn(),
      })
      return () => h('div')
    },
  }))
  return { wrapper, api }
}

let wrappers: ReturnType<typeof mount>[] = []
afterEach(() => { wrappers.forEach((wrapper) => wrapper.unmount()); wrappers = [] })

describe('useBirthdayVideoSource', () => {
  it('非生日状态保持 idle，不读取视频', async () => {
    const getVideo = vi.fn(async () => ({ blob: blob() }))
    const { wrapper, api } = mountSource(ref(false), { getVideo })
    wrappers.push(wrapper)
    await flushPromises()

    expect(api.status.value).toBe('idle')
    expect(api.url.value).toBe('')
    expect(getVideo).not.toHaveBeenCalled()
  })

  it('打开后从仓储读取 Blob，创建本次打开专用的 Object URL', async () => {
    const stored = blob('本地视频')
    const createObjectURL = vi.fn(() => 'blob:first')
    const active = ref(true)
    const getVideo = vi.fn(async () => ({ blob: stored }))
    const { wrapper, api } = mountSource(active, { getVideo, createObjectURL })
    wrappers.push(wrapper)

    expect(api.status.value).toBe('loading')
    await flushPromises()
    expect(api.status.value).toBe('ready')
    expect(api.url.value).toBe('blob:first')
    expect(getVideo).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledWith(stored)
  })

  it('关闭后释放 URL；再次打开会重新读取并创建新 URL，不复用旧地址', async () => {
    const createObjectURL = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
    const revokeObjectURL = vi.fn()
    const active = ref(true)
    const { wrapper, api } = mountSource(active, { getVideo: async () => ({ blob: blob() }), createObjectURL, revokeObjectURL })
    wrappers.push(wrapper)
    await flushPromises()

    active.value = false
    await flushPromises()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:first')
    expect(api.url.value).toBe('')
    expect(api.status.value).toBe('idle')

    active.value = true
    await flushPromises()
    expect(createObjectURL).toHaveBeenCalledTimes(2)
    expect(api.url.value).toBe('blob:second')
    expect(api.status.value).toBe('ready')
    expect(revokeObjectURL).toHaveBeenCalledTimes(1)
  })

  it('没有保存视频时是 missing，不创建空 URL', async () => {
    const createObjectURL = vi.fn(() => 'blob:none')
    const { wrapper, api } = mountSource(ref(true), { getVideo: async () => undefined, createObjectURL })
    wrappers.push(wrapper)
    await flushPromises()

    expect(api.status.value).toBe('missing')
    expect(api.url.value).toBe('')
    expect(createObjectURL).not.toHaveBeenCalled()
  })

  it('读取 IndexedDB 抛错时是 error，不把异常丢给界面', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { wrapper, api } = mountSource(ref(true), { getVideo: async () => { throw new Error('idb denied') } })
    wrappers.push(wrapper)
    await flushPromises()

    expect(api.status.value).toBe('error')
    expect(api.url.value).toBe('')
    consoleError.mockRestore()
  })

  it('在读取完成前关闭，不会在关闭后创建泄漏的 Object URL', async () => {
    const pending = deferred<{ blob: Blob } | null>()
    const createObjectURL = vi.fn(() => 'blob:late')
    const active = ref(true)
    const { wrapper, api } = mountSource(active, { getVideo: () => pending.promise, createObjectURL })
    wrappers.push(wrapper)
    expect(api.status.value).toBe('loading')

    active.value = false
    await flushPromises()
    pending.resolve({ blob: blob() })
    await flushPromises()
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(api.url.value).toBe('')
    expect(api.status.value).toBe('idle')
  })

  it('组件卸载时释放当前 URL', async () => {
    const revokeObjectURL = vi.fn()
    const active = ref(true)
    const { wrapper, api } = mountSource(active, { getVideo: async () => ({ blob: blob() }), createObjectURL: () => 'blob:live', revokeObjectURL })
    await flushPromises()
    expect(api.url.value).toBe('blob:live')
    wrapper.unmount()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:live')
  })
})
