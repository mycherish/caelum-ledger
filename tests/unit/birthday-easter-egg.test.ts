// @vitest-environment happy-dom
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBirthdayEasterEgg } from '../../src/composables/useBirthdayEasterEgg'
import { BIRTHDAY_AUTO_SHOWN_KEY, type BirthdayStorage } from '../../src/domain/birthday'

type Api = ReturnType<typeof useBirthdayEasterEgg>

function memoryStorage(initial: string | null = null): BirthdayStorage & { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> } {
  let value = initial
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn((_key: string, next: string) => { value = next }),
  }
}

interface MountOptions {
  now?: () => Date
  local?: BirthdayStorage | null
  session?: BirthdayStorage | null
  hasReadyVideo?: () => Promise<boolean>
  isHome?: () => boolean
}

function mountEgg(options: MountOptions = {}) {
  let api: Api | null = null
  const wrapper = mount(defineComponent({
    setup() {
      api = useBirthdayEasterEgg({
        now: options.now ?? birthday,
        localStorage: options.local === undefined ? memoryStorage() : options.local,
        sessionStorage: options.session === undefined ? memoryStorage() : options.session,
        hasReadyVideo: options.hasReadyVideo ?? (async () => true),
        isHome: options.isHome ?? (() => true),
      })
      return () => h('div')
    },
  }))
  return { wrapper, api: api as unknown as Api }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}

const birthday = () => new Date('2026-12-17T04:00:00.000Z')
const ordinaryDay = () => new Date('2026-12-16T04:00:00.000Z')
const dayAfterBirthday = () => new Date('2026-12-17T16:00:00.000Z')

let mounted: ReturnType<typeof mount>[] = []
afterEach(() => {
  mounted.forEach((wrapper) => wrapper.unmount())
  mounted = []
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  vi.restoreAllMocks()
})

describe('useBirthdayEasterEgg · 就绪门槛', () => {
  it('17 日没有视频：不打开、不展示入口，也不写当天已展示标记', async () => {
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, hasReadyVideo: async () => false })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
    expect(local.setItem).not.toHaveBeenCalled()
  })

  it('读取视频抛错时视为未就绪，不打开也不消耗自动展示机会', async () => {
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, hasReadyVideo: async () => { throw new Error('idb denied') } })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
  })

  it('全部条件满足时才自动展示，标记在异步确认视频有效之后才写入', async () => {
    const ready = deferred<boolean>()
    const local = memoryStorage()
    let checks = 0
    const { wrapper, api } = mountEgg({ local, hasReadyVideo: () => { checks += 1; return ready.promise } })
    mounted.push(wrapper)
    await Promise.resolve()
    expect(checks).toBe(1)
    expect(api.birthdayOpen.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    ready.resolve(true)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('生日之前：即使视频就绪也不展示、不写标记、不读取视频', async () => {
    const hasReadyVideo = vi.fn(async () => true)
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, now: ordinaryDay, hasReadyVideo })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(false)
    expect(api.archiveVisible.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
    expect(hasReadyVideo).not.toHaveBeenCalled()
    api.openGift()
    expect(api.birthdayOpen.value).toBe(false)
  })

  it('已有当天标记：不读取视频、不自动弹，但保留手动入口', async () => {
    const local = memoryStorage('1')
    const hasReadyVideo = vi.fn(async () => true)
    const { wrapper, api } = mountEgg({ local, hasReadyVideo })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(true)
    expect(hasReadyVideo).not.toHaveBeenCalled()
  })
})

describe('useBirthdayEasterEgg · 生日后的常驻贺卡', () => {
  it('生日次日零时起不自动弹、不读取视频、不写标记，但入口常驻且可手动打开', async () => {
    const local = memoryStorage()
    const hasReadyVideo = vi.fn(async () => true)
    const { wrapper, api } = mountEgg({ local, now: dayAfterBirthday, hasReadyVideo })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.archiveVisible.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(api.birthdayOpen.value).toBe(false)
    expect(hasReadyVideo).not.toHaveBeenCalled()
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
    expect(local.setItem).not.toHaveBeenCalled()

    api.openGift()
    expect(api.birthdayOpen.value).toBe(true)
    expect(api.archiveVisible.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
    expect(local.setItem).not.toHaveBeenCalled()
  })

  it('生日后即使视频未就绪且已有旧标记，入口仍常驻，手动打开也无需视频', async () => {
    const hasReadyVideo = vi.fn(async () => false)
    const { wrapper, api } = mountEgg({ now: dayAfterBirthday, local: memoryStorage('1'), hasReadyVideo })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.archiveVisible.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(hasReadyVideo).not.toHaveBeenCalled()
    api.openGift()
    expect(api.birthdayOpen.value).toBe(true)
  })

  it('生日当天仍按原规则自动展示；跨到次日并关闭后只留常驻贺卡，不再自动弹', async () => {
    let current = birthday()
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, now: () => current, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.archiveVisible.value).toBe(false)
    expect(api.birthdayOpen.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
    api.closeGift()

    current = dayAfterBirthday()
    setVisibility('visible')
    await flushPromises()
    expect(api.archiveVisible.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(api.birthdayOpen.value).toBe(false)

    api.openGift()
    expect(api.birthdayOpen.value).toBe(true)
    expect(api.archiveVisible.value).toBe(true)
  })

  it('生日当天在途的视频检查跨过午夜后不自动展示、不写标记，只保留归档入口', async () => {
    let current = birthday()
    const ready = deferred<boolean>()
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, now: () => current, hasReadyVideo: () => ready.promise })
    mounted.push(wrapper)
    await Promise.resolve()

    current = dayAfterBirthday()
    ready.resolve(true)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(api.archiveVisible.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
    expect(local.setItem).not.toHaveBeenCalled()
  })
})

describe('useBirthdayEasterEgg · 首页门槛与异步防重', () => {
  it('不在账本首页：不自动弹、不写标记；回到首页后才自动弹出', async () => {
    const home = ref(false)
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, isHome: () => home.value, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    home.value = true
    await nextTick()
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('异步检查期间离开首页：迟到的有效结果不会写标记或打开封面；回首页重新检查', async () => {
    const ready = deferred<boolean>()
    const home = ref(true)
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, isHome: () => home.value, hasReadyVideo: () => ready.promise })
    mounted.push(wrapper)
    await Promise.resolve()
    home.value = false
    await nextTick()

    ready.resolve(true)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    home.value = true
    await nextTick()
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('多次 refresh 同时在途只自动展示并写入一次', async () => {
    const ready = deferred<boolean>()
    const local = memoryStorage()
    const session = memoryStorage()
    let checks = 0
    const { wrapper, api } = mountEgg({ local, session, hasReadyVideo: () => { checks += 1; return ready.promise } })
    mounted.push(wrapper)
    void api.refresh()
    void api.refresh()
    await Promise.resolve()
    expect(checks).toBeGreaterThanOrEqual(1)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    ready.resolve(true)
    await flushPromises()
    await nextTick()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.setItem).toHaveBeenCalledTimes(1)
    expect(session.setItem).toHaveBeenCalledTimes(1)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('页面重新可见时从 16 日跨到 17 日且视频就绪，也会首次自动触发', async () => {
    let current = ordinaryDay()
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, now: () => current, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)

    current = birthday()
    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('页面不可见时完成的检查不会打开封面或写标记；再次可见时再触发', async () => {
    const ready = deferred<boolean>()
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, hasReadyVideo: () => ready.promise })
    mounted.push(wrapper)
    await Promise.resolve()
    setVisibility('hidden')
    ready.resolve(true)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })
})

describe('useBirthdayEasterEgg · 关闭、重看与存储', () => {
  it('关闭后同页再评估或重新进入都不再自动弹，但手动可重看', async () => {
    const local = memoryStorage()
    const first = mountEgg({ local, hasReadyVideo: async () => true })
    mounted.push(first.wrapper)
    await flushPromises()
    expect(first.api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')

    first.api.closeGift()
    expect(first.api.birthdayOpen.value).toBe(false)
    expect(first.api.giftVisible.value).toBe(true)
    setVisibility('visible')
    await flushPromises()
    expect(first.api.birthdayOpen.value).toBe(false)

    const second = mountEgg({ local, hasReadyVideo: async () => true })
    mounted.push(second.wrapper)
    await flushPromises()
    expect(second.api.birthdayOpen.value).toBe(false)
    expect(second.api.giftVisible.value).toBe(true)
    second.api.openGift()
    expect(second.api.birthdayOpen.value).toBe(true)
  })

  it('手动打开也会在真正展示封面时写标记，关闭后当天不再自动弹', async () => {
    const home = ref(false)
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, isHome: () => home.value, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    api.openGift()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
    api.closeGift()

    home.value = true
    await nextTick()
    await flushPromises()
    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(true)
  })

  it('storage 全部不可用时，同一页面内仍不会重复自动弹，入口保留', async () => {
    const { wrapper, api } = mountEgg({ local: null, session: null, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(api.giftVisible.value).toBe(true)
    api.closeGift()
    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(true)
  })

  it('localStorage 写失败时回退 sessionStorage', async () => {
    const blocked: BirthdayStorage = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    const session = memoryStorage()
    const { wrapper, api } = mountEgg({ local: blocked, session, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()

    expect(api.birthdayOpen.value).toBe(true)
    expect(session.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })
})

describe('useBirthdayEasterEgg · 稍后展示', () => {
  it('延后只抑制本次前台自动弹出，不写已展示标记；下次回到前台再自动展示并写标记', async () => {
    const home = ref(false)
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, isHome: () => home.value, hasReadyVideo: async () => true })
    mounted.push(wrapper)
    await flushPromises()
    api.deferUntilNextOpen()
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    home.value = true
    await nextTick()
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
    expect(api.giftVisible.value).toBe(false)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()

    setVisibility('hidden')
    await Promise.resolve()
    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
  })

  it('延后期间若手动点开礼物，则正常展示并写标记，之后不会自动重复', async () => {
    const home = ref(true)
    const ready = deferred<boolean>()
    const local = memoryStorage()
    const { wrapper, api } = mountEgg({ local, isHome: () => home.value, hasReadyVideo: () => ready.promise })
    mounted.push(wrapper)
    api.deferUntilNextOpen()
    ready.resolve(true)
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)

    api.openGift()
    expect(api.birthdayOpen.value).toBe(true)
    expect(local.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBe('1')
    api.closeGift()
    setVisibility('visible')
    await flushPromises()
    expect(api.birthdayOpen.value).toBe(false)
  })
})
