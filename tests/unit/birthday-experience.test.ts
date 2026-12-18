// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BirthdayExperience from '../../src/components/birthday/BirthdayExperience.vue'
import BirthdayGiftEntry from '../../src/components/birthday/BirthdayGiftEntry.vue'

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

function mountExperience(props: Record<string, unknown> = {}) {
  return mount(BirthdayExperience, {
    props: { videoUrl: '', photoUrl: '', ...props },
    attachTo: document.body,
  })
}

const bodyText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')

function el<T extends Element = HTMLElement>(selector: string): T {
  const found = document.querySelector(selector) as T | null
  if (!found) throw new Error('missing element: ' + selector)
  return found
}

function cssBlockAfter(source: string, marker: string): string {
  const start = source.indexOf(marker)
  const open = start < 0 ? -1 : source.indexOf('{', start)
  if (open < 0) return ''
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  return ''
}

async function click(selector: string): Promise<void> {
  el(selector).click()
  await nextTick()
}

beforeEach(() => {
  stubMotionPreferences(true)
  document.documentElement.className = ''
  document.body.innerHTML = ''
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  document.documentElement.className = ''
  vi.restoreAllMocks()
})

describe('BirthdayExperience · 封面', () => {
  it('打开后是模态全屏封面，显示指定文案并锁住背景', async () => {
    const wrapper = mountExperience()
    await nextTick()

    const dialog = document.querySelector('dialog.cl-bday') as HTMLDialogElement
    expect(dialog).toBeTruthy()
    expect(dialog.open).toBe(true)
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(bodyText()).toContain('生日快乐，')
    expect(bodyText()).toContain('老婆。')
    expect(bodyText()).toContain('今天的第一笔账，先别急着记。')
    expect(document.querySelector('.cl-bday-cover.is-active')).toBeTruthy()
    expect(document.querySelectorAll('.cl-bday-scene.is-active')).toHaveLength(1)
    expect(document.documentElement.classList.contains('cl-birthday-open')).toBe(true)

    wrapper.unmount()
    expect(document.documentElement.classList.contains('cl-birthday-open')).toBe(false)
  })

  it('「先不拆」或 Esc 会请求关闭', async () => {
    const wrapper = mountExperience()
    await nextTick()

    el('.cl-bday-quiet').click()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()

    const second = mountExperience()
    await nextTick()
    el('dialog.cl-bday').dispatchEvent(new Event('cancel', { cancelable: true }))
    await nextTick()
    expect(second.emitted('close')).toHaveLength(1)
    second.unmount()
  })
})

describe('BirthdayExperience · 影片和降级', () => {
  it('没有本地视频时：拆开礼物显示温和提示，不出现管理入口，可去看纪念卡', async () => {
    const wrapper = mountExperience()
    await nextTick()

    await click('[data-bday-action="open-gift"]')

    expect(document.querySelector('.cl-bday-film.is-active')).toBeTruthy()
    expect(document.querySelector('.cl-bday-card.is-active')).toBeNull()
    expect(bodyText()).toContain('小电影还在准备中')
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|生日彩蛋管理|生日视频管理/)

    await click('[data-bday-action="go-card"]')
    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    expect(document.querySelector('.cl-bday-cover.is-active')).toBeNull()
    expect(bodyText()).toContain('欠你一个生日快乐')
    expect(bodyText()).toContain('利息是一辈子')
    expect(bodyText()).toContain('我们有了女儿')
    expect(bodyText()).toContain('谢谢你一直陪着我')
    expect(document.querySelector('.cl-bday-photo-fallback')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="accept-gift"]')).toBeTruthy()

    await click('[data-bday-action="accept-gift"]')
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('读取本机视频失败时：只显示体验内降级和纪念卡入口，没有重新导入入口', async () => {
    const wrapper = mountExperience({ videoSourceStatus: 'error' })
    await nextTick()

    await click('[data-bday-action="open-gift"]')
    expect(bodyText()).toContain('没能打开这段小电影')
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|管理/)
    expect(document.querySelector('.cl-bday-card.is-active')).toBeNull()
    await click('[data-bday-action="go-card"]')
    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    wrapper.unmount()
  })

  it('本地视频来源仍在加载时显示等待，就绪后自动开始播放', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountExperience({ videoSourceStatus: 'loading' })
    await nextTick()

    await click('[data-bday-action="open-gift"]')
    expect(bodyText()).toContain('小电影准备中')
    expect(play).not.toHaveBeenCalled()

    await wrapper.setProps({ videoUrl: 'blob:local-video', videoSourceStatus: 'ready' })
    await nextTick()
    expect(play).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.cl-bday-film.is-active')).toBeTruthy()
    wrapper.unmount()
  })

  it('正常播放入口不出现任何管理操作，只保留纯净的短片体验', async () => {
    const wrapper = mountExperience({ videoUrl: 'blob:local-family-film' })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    el('video.cl-bday-video').dispatchEvent(new Event('playing'))
    await nextTick()
    expect(document.querySelector('video.cl-bday-video')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|替换视频|删除本地视频|生日彩蛋管理|生日视频管理|MP4|\.mp4/)
    wrapper.unmount()
  })

  it('视频加载失败：停在影片段给出降级，可重试或继续到纪念卡', async () => {
    const wrapper = mountExperience({ videoUrl: 'https://example.test/video.mp4' })
    await nextTick()

    await click('[data-bday-action="open-gift"]')
    await Promise.resolve()
    await nextTick()

    expect(document.querySelector('.cl-bday-film.is-active')).toBeTruthy()
    const video = document.querySelector('video.cl-bday-video') as HTMLVideoElement
    expect(video.getAttribute('src')).toBe('https://example.test/video.mp4')
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.hasAttribute('controls')).toBe(false)

    video.dispatchEvent(new Event('error'))
    await nextTick()

    expect(bodyText()).toContain('视频这一次没加载出来')
    expect(document.querySelector('[data-bday-action="retry-video"]')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="go-card"]')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|管理/)

    await click('[data-bday-action="go-card"]')
    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    wrapper.unmount()
  })

  it('视频 ended 后自然进入纪念卡', async () => {
    const wrapper = mountExperience({ videoUrl: 'https://example.test/video.mp4' })
    await nextTick()

    await click('[data-bday-action="open-gift"]')
    await Promise.resolve()
    await nextTick()

    const video = document.querySelector('video.cl-bday-video') as HTMLVideoElement
    video.dispatchEvent(new Event('ended'))
    await nextTick()

    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    wrapper.unmount()
  })

  it('非减少动态时 ended 先进入淡出，淡出结束才进入纪念卡', async () => {
    stubMotionPreferences(false)
    vi.useFakeTimers()
    const wrapper = mountExperience({ videoUrl: 'https://example.test/video.mp4' })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    await Promise.resolve()
    await nextTick()

    document.querySelector('video.cl-bday-video')!.dispatchEvent(new Event('ended'))
    await nextTick()
    expect(document.querySelector('.cl-bday-film.is-active')?.classList.contains('is-ended')).toBe(true)
    expect(document.querySelector('.cl-bday-card.is-active')).toBeNull()

    vi.advanceTimersByTime(400)
    await nextTick()
    expect(document.querySelector('.cl-bday-card.is-active')).toBeNull()
    vi.advanceTimersByTime(500)
    await nextTick()
    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    expect(document.querySelector('.cl-bday-film.is-active')).toBeNull()
    wrapper.unmount()
  })

  it('点「拆开礼物」时在同一个调用栈里启动播放，不把 play() 推迟到下一帧', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountExperience({ videoUrl: 'https://example.test/video.mp4' })
    await nextTick()

    expect(play).not.toHaveBeenCalled()
    el('[data-bday-action="open-gift"]').click()
    expect(play).toHaveBeenCalledTimes(1)
    await nextTick()
    expect(document.querySelector('.cl-bday-film.is-active')).toBeTruthy()
    wrapper.unmount()
  })

  it('播放中轻点先暂停才显示退出；点退出会关闭整个生日体验', async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const wrapper = mountExperience({ videoUrl: 'blob:local-family-film' })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    const video = el<HTMLVideoElement>('video.cl-bday-video')
    video.dispatchEvent(new Event('playing'))
    await nextTick()
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()

    await click('.cl-bday-player-surface')
    expect(pause).toHaveBeenCalled()
    video.dispatchEvent(new Event('pause'))
    await nextTick()
    expect(bodyText()).toContain('已暂停')
    const exit = document.querySelector('[data-bday-action="exit-video"]') as HTMLButtonElement
    expect(exit).toBeTruthy()
    exit.click()
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })

  it('照片加载失败：换成占位，纪念卡文案仍完整', async () => {
    const wrapper = mountExperience({ photoUrl: 'https://example.test/family.jpg' })
    await nextTick()

    await click('[data-bday-action="open-gift"]')

    const photo = document.querySelector('img.cl-bday-photo-img') as HTMLImageElement
    expect(photo.getAttribute('src')).toBe('https://example.test/family.jpg')
    photo.dispatchEvent(new Event('error'))
    await nextTick()

    expect(document.querySelector('.cl-bday-photo-fallback')).toBeTruthy()
    expect(bodyText()).toContain('今天这一笔，我替你记：')
    wrapper.unmount()
  })
})

describe('BirthdayExperience · 相框重温', () => {
  it('纪念卡把真实照片、轻触提示和原有落款放在同一相框区域', async () => {
    const photoUrl = 'https://example.test/family.jpg'
    const wrapper = mountExperience({ photoUrl })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    await click('[data-bday-action="go-card"]')

    const trigger = el<HTMLButtonElement>('.cl-bday-photo-trigger')
    expect(trigger.tagName).toBe('BUTTON')
    expect(trigger.getAttribute('type')).toBe('button')
    expect(trigger.querySelector('.cl-bday-photo-frame img.cl-bday-photo-img')?.getAttribute('src')).toBe(photoUrl)
    const hint = trigger.querySelector('.cl-bday-photo-hint')
    expect(hint?.textContent?.trim()).toBe('轻触相框，重温我们的故事')
    expect(el('figure.cl-bday-photo figcaption').textContent?.trim()).toBe('我们仨 · 2026')
    expect(bodyText()).toContain('今天这一笔，我替你记：')
    expect(bodyText()).toContain('欠你一个生日快乐，利息是一辈子。')
    expect(bodyText()).toContain('收下这份礼物')
    wrapper.unmount()
  })

  it('第一次进入纪念卡时标题焦点不会把卡片滚下去，保留相框顶部与胶带', async () => {
    const wrapper = mountExperience({ videoUrl: 'blob:local-family-film', photoUrl: 'https://example.test/family.jpg' })
    await nextTick()
    const scroller = el<HTMLElement>('.cl-bday-card-scroll')
    const title = el<HTMLElement>('.cl-bday-letter-core')
    let scrollTop = 17
    Object.defineProperty(scroller, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => { scrollTop = value },
    })
    const titleFocus = vi.spyOn(title, 'focus').mockImplementation((options?: FocusOptions) => {
      if (!options?.preventScroll) scrollTop = 26
    })
    await click('[data-bday-action="open-gift"]')
    el<HTMLVideoElement>('video.cl-bday-video').dispatchEvent(new Event('ended'))
    await nextTick()
    await nextTick()

    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    expect(scroller.scrollTop).toBe(0)
    expect(titleFocus).toHaveBeenCalledWith({ preventScroll: true })
    wrapper.unmount()
  })

  it('从纪念卡轻触相框时复用同一个全屏播放器和视频元素，并从片头开始播放', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountExperience({ videoUrl: 'blob:local-family-film', photoUrl: 'https://example.test/family.jpg' })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    const video = el<HTMLVideoElement>('video.cl-bday-video')
    Object.defineProperty(video, 'duration', { configurable: true, value: 59 })
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 59 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    video.dispatchEvent(new Event('ended'))
    await nextTick()
    await nextTick()
    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    expect(document.querySelector('.cl-bday-film.is-active')).toBeNull()
    expect(play).toHaveBeenCalledTimes(1)

    await click('.cl-bday-photo-trigger')
    expect(document.querySelector('.cl-bday-film.is-active')).toBeTruthy()
    expect(document.querySelectorAll('video.cl-bday-video')).toHaveLength(1)
    expect(el('video.cl-bday-video')).toBe(video)
    expect(play).toHaveBeenCalledTimes(2)
    expect(video.currentTime).toBe(0)
    expect(document.querySelector('.cl-bday-film')?.getAttribute('data-state')).toBe('loading')

    video.dispatchEvent(new Event('playing'))
    await nextTick()
    expect(document.querySelector('.cl-bday-film')?.getAttribute('data-state')).toBe('playing')
    expect(el('.cl-bday-player-rail-fill').style.transform).toBe('scaleX(0)')
    wrapper.unmount()
  })

  it('重播结束回到原纪念卡，恢复滚动位置和相框焦点，原有文案与收下入口保留', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountExperience({ videoUrl: 'blob:local-family-film', photoUrl: 'https://example.test/family.jpg' })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    const video = el<HTMLVideoElement>('video.cl-bday-video')
    Object.defineProperty(video, 'duration', { configurable: true, value: 59 })
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 59 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    video.dispatchEvent(new Event('ended'))
    await nextTick()
    await nextTick()

    const scroller = el<HTMLElement>('.cl-bday-card-scroll')
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, writable: true, value: 327 })
    await click('.cl-bday-photo-trigger')
    expect(play).toHaveBeenCalledTimes(2)
    video.dispatchEvent(new Event('playing'))
    await nextTick()
    video.currentTime = 59
    video.dispatchEvent(new Event('timeupdate'))
    await nextTick()
    video.dispatchEvent(new Event('ended'))
    await nextTick()
    await nextTick()

    expect(document.querySelector('.cl-bday-card.is-active')).toBeTruthy()
    expect(document.querySelector('.cl-bday-film.is-active')).toBeNull()
    expect(scroller.scrollTop).toBe(327)
    const trigger = el<HTMLButtonElement>('.cl-bday-photo-trigger')
    expect(document.activeElement).toBe(trigger)
    expect(wrapper.emitted('close')).toBeUndefined()
    for (const copy of ['轻触相框，重温我们的故事', '我们仨 · 2026', '今天这一笔，我替你记：', '谢谢你一直陪着我。', '收下这份礼物']) {
      expect(bodyText()).toContain(copy)
    }
    await click('[data-bday-action="accept-gift"]')
    expect(wrapper.emitted('close')).toHaveLength(1)
    wrapper.unmount()
  })
})

describe('BirthdayGiftEntry', () => {
  it('显示「今天的礼物」并发出 open', async () => {
    const wrapper = mount(BirthdayGiftEntry)
    expect(wrapper.text()).toContain('今天的礼物')
    expect(wrapper.get('button').attributes('aria-label')).toBe('重看今天的生日礼物')

    await wrapper.trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
  })

  it('生日过后显示常驻「生日贺卡」并发出 open', async () => {
    const wrapper = mount(BirthdayGiftEntry, { props: { archived: true } })
    expect(wrapper.text()).toContain('生日贺卡')
    expect(wrapper.text()).not.toContain('今天的礼物')
    expect(wrapper.get('button').attributes('aria-label')).toBe('重看生日贺卡')

    await wrapper.trigger('click')
    expect(wrapper.emitted('open')).toHaveLength(1)
  })
})

describe('BirthdayExperience · 生日后回看提示', () => {
  it('生日过后提示可从账本页的「生日贺卡」再次打开', async () => {
    const wrapper = mountExperience({ archived: true })
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    await click('[data-bday-action="go-card"]')

    expect(el('.cl-bday-card-hint').textContent?.trim()).toBe('以后想再看，可以从账本页的「生日贺卡」打开。')
    wrapper.unmount()
  })

  it('生日当天仍提示当日可在账本页打开「今天的礼物」', async () => {
    const wrapper = mountExperience()
    await nextTick()
    await click('[data-bday-action="open-gift"]')
    await click('[data-bday-action="go-card"]')

    expect(el('.cl-bday-card-hint').textContent?.trim()).toBe('今天之内，想再看可以从账本页的「今天的礼物」打开。')
    wrapper.unmount()
  })
})

describe('PWA 沉浸式声明', () => {
  const config = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8')
  const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
  it('主屏优先尝试 fullscreen，保留 standalone 回退，并继续使用 viewport-fit=cover', () => {
    expect(config).toMatch(/display_override:\s*\[\s*'fullscreen',\s*'standalone'\s*\]/)
    expect(config).toMatch(/display:\s*'standalone'/)
    expect(indexHtml).toContain('viewport-fit=cover')
    expect(indexHtml).toContain('apple-mobile-web-app-capable')
  })
  it('不调用原生 video 全屏或移除 playsinline，不破坏 Safari 系统播放兼容性', () => {
    const film = readFileSync(resolve(process.cwd(), 'src/components/birthday/BirthdayFilmPlayer.vue'), 'utf8')
    expect(film).not.toContain('webkitEnterFullscreen')
    expect(film).not.toContain('requestFullscreen')
    expect(film).toContain('playsinline')
    expect(film).not.toMatch(/<video[^>]*\scontrols(?:\s|>|=)/)
  })
  it('预缓存 JPG 类型的全家福，但仍不把本地视频格式带入预缓存', () => {
    const patterns = config.match(/globPatterns:\s*\[([^\]]*)\]/)?.[1] ?? ''
    expect(patterns).toMatch(/jpg/)
    expect(patterns).toMatch(/jpeg/)
    expect(patterns).not.toMatch(/mp4|webm|mov|m4v/i)
  })
})

describe('生日彩蛋样式契约', () => {
  const sourceFiles = ['BirthdayExperience.vue', 'BirthdayFilmPlayer.vue']
  const sources = sourceFiles.map((file) => ({
    file,
    source: readFileSync(resolve(process.cwd(), 'src/components/birthday', file), 'utf8'),
  }))

  it.each(sources)('$file 只用 token 取色，不写死颜色，也不使用 !important', ({ source }) => {
    const style = source.slice(source.indexOf('<style>'), source.lastIndexOf('</style>'))
    expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(/i)
    expect(source).not.toContain('!important')
    expect(style).not.toContain('backdrop-filter')
    expect(style).not.toContain('filter:')
  })

  it('生日体验和独立播放器都有减少动态效果的专门处理', () => {
    for (const { source } of sources) expect(source).toContain('prefers-reduced-motion')
  })

  it('封面仍由全屏 scene 绝对定位，不被子规则缩成内容高度', () => {
    const source = sources[0].source
    const style = source.slice(source.indexOf('<style>'), source.lastIndexOf('</style>'))
    const coverBlock = style.match(/\.cl-bday-cover\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(coverBlock).not.toMatch(/position\s*:/)
  })
  it('全家福完整等比显示，推近仅轻微放大整个相框并放在减少动态保护内', () => {
    const source = sources[0].source
    const style = source.slice(source.indexOf('<style>'), source.lastIndexOf('</style>'))
    const imageBlock = style.match(/\.cl-bday-photo-img\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(imageBlock).toContain('object-fit: contain')
    expect(imageBlock).toContain('height: auto')
    expect(style).not.toMatch(/object-fit:\s*(?:cover|fill)/i)

    const motion = cssBlockAfter(style, '@media (prefers-reduced-motion: no-preference)')
    expect(motion).not.toBe('')
    const pushRule = motion.match(/\.cl-bday-card\.is-active \.cl-bday-photo-push\s*\{([^}]*)\}/)?.[1] ?? ''
    const timing = pushRule.match(/animation:\s*cl-bday-photo-push\s+(\d+(?:\.\d+)?)s/)
    expect(timing).toBeTruthy()
    expect(Number(timing?.[1])).toBeGreaterThanOrEqual(8)

    const keyframes = cssBlockAfter(style, '@keyframes cl-bday-photo-push')
    const scales = [...keyframes.matchAll(/scale\(([\d.]+)\)/g)].map((match) => Number(match[1]))
    expect(scales.length).toBeGreaterThan(0)
    expect(Math.max(...scales)).toBeLessThanOrEqual(1.03)
  })
})
