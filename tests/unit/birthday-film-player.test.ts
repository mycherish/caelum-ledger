// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BirthdayFilmPlayer from '../../src/components/birthday/BirthdayFilmPlayer.vue'

type SourceStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'
interface PlayerApi { startPlayback(): void; pausePlayback(): void; focusSurface(): void }

function mountPlayer(overrides: Record<string, unknown> = {}) {
  return mount(BirthdayFilmPlayer, {
    props: { active: true, videoUrl: 'blob:local-video', videoSourceStatus: 'ready', ...overrides },
    attachTo: document.body,
  })
}

const bodyText = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
const api = (wrapper: ReturnType<typeof mountPlayer>) => wrapper.vm as unknown as PlayerApi
const videoEl = () => document.querySelector('video.cl-bday-video') as HTMLVideoElement

async function startPlaying(wrapper: ReturnType<typeof mountPlayer>) {
  api(wrapper).startPlayback()
  await flushPromises()
  videoEl().dispatchEvent(new Event('playing'))
  await nextTick()
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('BirthdayFilmPlayer · 沉浸式放映', () => {
  it('使用自定义控制界面：不启用原生 controls，有 playsinline，且没有文件名或管理信息', async () => {
    const wrapper = mountPlayer({ videoUrl: 'blob:private-family-video' })
    await nextTick()
    const video = videoEl()
    expect(video.hasAttribute('controls')).toBe(false)
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.getAttribute('src')).toBe('blob:private-family-video')
    expect(video.getAttribute('aria-label')).toBe('给老婆的生日小电影')
    expect(bodyText()).not.toMatch(/导入|替换|删除|管理|MP4|\.mp4/)
    wrapper.unmount()
  })

  it('播放中保持干净画面；轻点暂停后才出现退出、播放键、进度与静音', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const wrapper = mountPlayer()
    await nextTick()

    api(wrapper).startPlayback()
    expect(play).toHaveBeenCalledTimes(1)
    await flushPromises()
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()
    expect(document.querySelector('.cl-bday-player-progress')).toBeNull()
    videoEl().dispatchEvent(new Event('playing'))
    await nextTick()

    expect(document.querySelector('.cl-bday-player-rail')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()
    expect(wrapper.get('.cl-bday-player-surface').attributes('aria-label')).toBe('暂停生日短片')

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    expect(pause).toHaveBeenCalledTimes(1)
    videoEl().dispatchEvent(new Event('pause'))
    await nextTick()

    expect(bodyText()).toContain('已暂停')
    expect(bodyText()).toContain('给老婆的生日小电影')
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeTruthy()
    expect(document.querySelector('.cl-bday-player-progress')).toBeTruthy()
    expect(wrapper.get('.cl-bday-player-surface').attributes('aria-label')).toBe('继续播放生日短片')

    const mute = document.querySelector('.cl-bday-player-mute') as HTMLButtonElement
    expect(mute.getAttribute('aria-label')).toBe('静音')
    mute.click()
    await nextTick()
    expect(videoEl().muted).toBe(true)
    expect(mute.getAttribute('aria-label')).toBe('取消静音')

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    expect(play).toHaveBeenCalledTimes(2)
    await flushPromises()
    videoEl().dispatchEvent(new Event('playing'))
    await nextTick()
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()
    wrapper.unmount()
  })

  it('退出只在控件显现后可用，并发出 exit 事件', async () => {
    const wrapper = mountPlayer()
    await nextTick()
    await startPlaying(wrapper)
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    videoEl().dispatchEvent(new Event('pause'))
    await nextTick()
    ;(document.querySelector('[data-bday-action="exit-video"]') as HTMLButtonElement).click()
    expect(wrapper.emitted('exit')).toHaveLength(1)
    wrapper.unmount()
  })

  it('暂停时展示自定义进度和时间，并用金色进度线反映播放位置', async () => {
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    Object.defineProperty(video, 'duration', { configurable: true, value: 10 })
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 2.5 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await startPlaying(wrapper)
    video.dispatchEvent(new Event('timeupdate'))
    await nextTick()
    const rail = document.querySelector('.cl-bday-player-rail-fill') as HTMLElement
    expect(rail.style.transform).toBe('scaleX(0.25)')

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    video.dispatchEvent(new Event('pause'))
    await nextTick()
    expect(bodyText()).toContain('0:02 / 0:10')
    expect(document.querySelector('.cl-bday-player-progress')?.getAttribute('aria-valuenow')).toBe('25')
    wrapper.unmount()
  })

  it('系统拦截自动播放时显示轻点播放；再次点击可恢复', async () => {
    const blocked = Object.assign(new Error('blocked'), { name: 'NotAllowedError' })
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValueOnce(blocked).mockResolvedValueOnce(undefined)
    const wrapper = mountPlayer()
    await nextTick()
    api(wrapper).startPlayback()
    await flushPromises()
    await nextTick()
    expect(bodyText()).toContain('轻点播放')
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeTruthy()
    expect(wrapper.get('.cl-bday-player-surface').attributes('aria-label')).toBe('轻点播放生日短片')

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    expect(play).toHaveBeenCalledTimes(2)
    videoEl().dispatchEvent(new Event('playing'))
    await nextTick()
    expect(document.querySelector('[data-bday-action="exit-video"]')).toBeNull()
    wrapper.unmount()
  })
})

describe('BirthdayFilmPlayer · 加载与降级', () => {
  it('视频来源加载中先显示等待；就绪后自动尝试播放', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountPlayer({ videoUrl: '', videoSourceStatus: 'loading' })
    await nextTick()
    expect(bodyText()).toContain('小电影准备中')
    expect(play).not.toHaveBeenCalled()

    await wrapper.setProps({ videoUrl: 'blob:late-video', videoSourceStatus: 'ready' })
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('没有视频时给出温和说明，只允许去纪念卡或退出，没有管理入口', async () => {
    const wrapper = mountPlayer({ videoUrl: '', videoSourceStatus: 'missing' })
    await nextTick()
    expect(bodyText()).toContain('小电影还在准备中')
    expect(bodyText()).toContain('先看写给你的话')
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|重新导入|生日彩蛋管理|生日视频管理/)

    ;(document.querySelector('[data-bday-action="go-card"]') as HTMLButtonElement).click()
    expect(wrapper.emitted('skip')).toHaveLength(1)
    await wrapper.get('[data-bday-action="exit-video"]').trigger('click')
    expect(wrapper.emitted('exit')).toHaveLength(1)
    wrapper.unmount()
  })

  it('读取本地视频失败时没有重新导入入口，仍能去纪念卡', async () => {
    const wrapper = mountPlayer({ videoUrl: '', videoSourceStatus: 'error' })
    await nextTick()
    expect(bodyText()).toContain('没能打开这段小电影')
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|管理/)
    await wrapper.get('[data-bday-action="go-card"]').trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)
    wrapper.unmount()
  })

  it('播放加载失败时显示再试一次或先看纪念卡，重试会重新 load 并 play', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    const load = vi.spyOn(video, 'load').mockImplementation(() => undefined)
    api(wrapper).startPlayback()
    video.dispatchEvent(new Event('error'))
    await nextTick()
    expect(bodyText()).toContain('视频这一次没加载出来')
    expect(document.querySelector('[data-bday-action="retry-video"]')).toBeTruthy()
    expect(document.querySelector('[data-bday-action="manage-video"]')).toBeNull()
    expect(bodyText()).not.toMatch(/导入|管理/)
    await wrapper.get('[data-bday-action="go-card"]').trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)

    await wrapper.get('[data-bday-action="retry-video"]').trigger('click')
    expect(load).toHaveBeenCalledTimes(1)
    expect(play).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('播放结束发出 ended，让外层负责过渡到纪念卡', async () => {
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    Object.defineProperty(video, 'duration', { configurable: true, value: 3 })
    await startPlaying(wrapper)
    video.dispatchEvent(new Event('ended'))
    await nextTick()
    expect(wrapper.emitted('ended')).toHaveLength(1)
    expect(wrapper.get('.cl-bday-film').classes()).toContain('is-ended')
    expect(wrapper.get('.cl-bday-film').attributes('data-state')).toBe('ended')
    wrapper.unmount()
  })

  it('按实际视频方向切换适配：竖屏进入铺满模式，横屏回到完整显示不拉伸', async () => {
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1080 })
    Object.defineProperty(video, 'videoHeight', { configurable: true, value: 1920 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    expect(wrapper.get('.cl-bday-film').classes()).toContain('is-portrait-video')

    Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1920 })
    Object.defineProperty(video, 'videoHeight', { configurable: true, value: 1080 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    expect(wrapper.get('.cl-bday-film').classes()).toContain('is-landscape-video')
    expect(wrapper.get('.cl-bday-film').classes()).not.toContain('is-portrait-video')
    wrapper.unmount()
  })
})

describe('BirthdayFilmPlayer · 样式契约', () => {
describe('BirthdayFilmPlayer · 重播', () => {
  it('播放结束后再次开始会回到片头，进度归零且能重新进入播放态', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    Object.defineProperty(video, 'duration', { configurable: true, value: 59 })
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 59 })
    video.dispatchEvent(new Event('loadedmetadata'))
    await nextTick()
    await startPlaying(wrapper)
    video.dispatchEvent(new Event('ended'))
    await nextTick()
    expect(wrapper.get('.cl-bday-film').attributes('data-state')).toBe('ended')

    api(wrapper).startPlayback()
    expect(video.currentTime).toBe(0)
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.cl-bday-film').attributes('data-state')).toBe('loading')
    expect(wrapper.get('.cl-bday-film').classes()).not.toContain('is-ended')

    video.dispatchEvent(new Event('playing'))
    await nextTick()
    expect(wrapper.get('.cl-bday-film').attributes('data-state')).toBe('playing')
    expect(document.querySelector('.cl-bday-player-rail-fill')?.style.transform).toBe('scaleX(0)')
    wrapper.unmount()
  })

  it('暂停后继续播放保留当前位置，不把暂停误当成播完重播', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const wrapper = mountPlayer()
    await nextTick()
    const video = videoEl()
    Object.defineProperty(video, 'currentTime', { configurable: true, writable: true, value: 12.5 })
    await startPlaying(wrapper)

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    expect(pause).toHaveBeenCalledTimes(1)
    video.dispatchEvent(new Event('pause'))
    await nextTick()
    expect(wrapper.get('.cl-bday-film').attributes('data-state')).toBe('paused')

    await wrapper.get('.cl-bday-player-surface').trigger('click')
    expect(play).toHaveBeenCalledTimes(2)
    expect(video.currentTime).toBe(12.5)
    wrapper.unmount()
  })
})

  const source = readFileSync(resolve(process.cwd(), 'src/components/birthday/BirthdayFilmPlayer.vue'), 'utf8')
  const style = source.slice(source.indexOf('<style>'), source.lastIndexOf('</style>'))
  it('只用 token 取色，不使用 !important、filter 或 backdrop-filter', () => {
    expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(/i)
    expect(source).not.toContain('!important')
    expect(style).not.toContain('backdrop-filter')
    expect(style).not.toContain('filter:')
  })
  it('按安全区域放置画面，完整显示而非裁切视频，并处理减少动态', () => {
    expect(source).toContain('var(--cl-safe-top)')
    expect(source).toContain('var(--cl-safe-bottom)')
    expect(source).toContain('object-fit: contain')
    expect(source).toContain('prefers-reduced-motion')
  })
  it('video 盒绝对贴合安全区 frame，避免小屏网格最小尺寸把竖屏画面上下裁掉', () => {
    const videoBlock = style.match(/\.cl-bday-video\s*\{[^}]*\}/)?.[0] ?? ''
    expect(videoBlock).toContain('position: absolute')
    expect(videoBlock).toContain('inset: 0')
  })
  it('横竖屏都保留完整画面，横屏继续使用暖色氛围背景', () => {
    const videoRule = style.match(/\.cl-bday-video\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(videoRule).toContain('object-fit: contain')
    expect(style).not.toMatch(/object-fit:\s*(cover|fill)/i)
    expect(style).toContain('.cl-bday-film.is-landscape-video .cl-bday-film-aura')
    expect(style).toContain('.cl-bday-film.is-active.is-landscape-video .cl-bday-film-aura')
    expect(style).toContain('animation: cl-bday-cinema-aura-wide')
  })
  it('结束态提供柔和淡出而不是瞬间切走', () => {
    expect(style).toMatch(/\.cl-bday-film\.is-active\.is-ended\s*\{/)
  })
})
