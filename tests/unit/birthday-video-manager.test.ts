// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BirthdayVideoManager from '../../src/components/birthday/BirthdayVideoManager.vue'
import { BIRTHDAY_VIDEO_ID, formatBirthdayVideoDuration, formatBirthdayVideoSize, toBirthdayVideoMetadata, type BirthdayVideoMetadata, type BirthdayVideoRecord } from '../../src/domain/birthday-video'
import { BIRTHDAY_AUTO_SHOWN_KEY } from '../../src/domain/birthday'
import { birthdayVideoRepository } from '../../src/repositories/birthday-video'
import { db } from '../../src/repositories/db'

const { importMock } = vi.hoisted(() => ({ importMock: vi.fn() }))
vi.mock('../../src/services/birthday-video-import', () => ({ importBirthdayVideo: importMock }))

function storedRecord(overrides: Partial<BirthdayVideoRecord> = {}): BirthdayVideoRecord {
  const blob = new Blob(['a-video-blob'], { type: 'video/mp4' })
  return {
    id: BIRTHDAY_VIDEO_ID, blob, fileName: '我们仨.mp4', mimeType: 'video/mp4',
    size: blob.size, format: 'mp4', importedAt: 1_791_000_000_000,
    durationSeconds: 18, width: 1080, height: 1920, ...overrides,
  }
}

function metadataFor(file: File): BirthdayVideoMetadata {
  return {
    fileName: file.name, mimeType: file.type || 'video/mp4', size: file.size, format: 'mp4',
    importedAt: 1_791_000_000_000, durationSeconds: 18, width: 1080, height: 1920,
  }
}

function stubMotionPreferences() {
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

function mountManager() {
  return mount(BirthdayVideoManager, { props: { open: true, teleport: false }, attachTo: document.body })
}

const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ')
function button(action: string): HTMLButtonElement {
  const found = document.querySelector<HTMLButtonElement>(`[data-bvm-action="${action}"]`)
  if (!found) throw new Error('missing action ' + action)
  return found
}
async function click(action: string): Promise<void> {
  button(action).click()
  await nextTick()
  await flushPromises()
}
async function chooseFile(wrapper: ReturnType<typeof mountManager>, file: File): Promise<void> {
  const input = wrapper.get('input[type="file"]').element as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change'))
  await nextTick()
}

let wrappers: ReturnType<typeof mountManager>[] = []
const mounted = () => { const wrapper = mountManager(); wrappers.push(wrapper); return wrapper }

beforeEach(async () => {
  stubMotionPreferences()
  await db.open()
  await db.birthdayVideos.clear()
  importMock.mockReset()
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:preview-video') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
})

afterEach(() => {
  wrappers.forEach((wrapper) => wrapper.unmount())
  wrappers = []
  document.body.innerHTML = ''
  document.documentElement.className = ''
  vi.restoreAllMocks()
})

describe('BirthdayVideoManager · 界面与入口', () => {
  it('没有本地视频时显示友好空态和选择视频入口；文件选择器不强制调用相机', async () => {
    const wrapper = mounted()
    await flushPromises()
    expect(text()).toContain('生日彩蛋管理')
    expect(text()).toContain('还没有本地视频')
    expect(text()).toContain('本地存储状态')
    expect(text()).toContain('尚未保存本地视频')
    expect(button('select-video').textContent).toContain('选择视频')
    const input = wrapper.get('input[type="file"]').element as HTMLInputElement
    expect(input.accept).toContain('video/mp4')
    expect(input.accept).toContain('video/quicktime')
    expect(input.getAttribute('capture')).toBeNull()
  })

  it('已有视频时显示名称、大小、时长和「已保存到本机」，并提供三个操作', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const wrapper = mounted()
    await flushPromises()
    expect(text()).toContain('我们仨.mp4')
    expect(text()).toContain(formatBirthdayVideoSize(12))
    expect(text()).toContain(formatBirthdayVideoDuration(18))
    expect(text()).toContain('已保存到本机')
    expect(text()).toContain('本地存储状态')
    expect(text()).toContain('已保存到本机，可离线播放')
    expect(button('preview-video').textContent).toContain('预览视频')
    expect(button('reimport').textContent).toContain('重新导入')
    expect(button('delete-video').textContent).toContain('删除本地视频')
  })

  it('已保存时提供「完成准备，下次打开时展示」操作；只发出事件，不改视频与展示状态', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const wrapper = mounted()
    await flushPromises()
    const later = button('finish-later')
    expect(later.textContent).toContain('完成准备，下次打开时展示')
    later.click()
    await nextTick()
    expect(wrapper.emitted('finish-later')).toHaveLength(1)
    expect(await birthdayVideoRepository.getMetadata()).not.toBeNull()
    expect(window.localStorage.getItem(BIRTHDAY_AUTO_SHOWN_KEY)).toBeNull()
  })

  it('关闭时释放预览 URL，不留下播放中的视频', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const wrapper = mounted()
    await flushPromises()
    await click('preview-video')
    expect(text()).toContain('返回管理')
    expect((document.querySelector('video') as HTMLVideoElement).getAttribute('src')).toBe('blob:preview-video')
    await wrapper.setProps({ open: false })
    await nextTick()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview-video')
  })
})

describe('BirthdayVideoManager · MP4 导入', () => {
  it('选择 MP4 后显示分阶段进度，成功后显示已保存到本机和新的文件信息', async () => {
    const file = new File(['0123456789012'], 'family.mp4', { type: 'video/mp4' })
    let finish!: (value: BirthdayVideoMetadata) => void
    let options!: { onStage?: (stage: string) => void }
    importMock.mockImplementation((_file: File, opts: { onStage?: (stage: string) => void }) => {
      options = opts
      return new Promise<BirthdayVideoMetadata>((resolve) => { finish = resolve })
    })
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, file)
    await nextTick()

    expect(importMock).toHaveBeenCalledTimes(1)
    expect(importMock.mock.calls[0][0]).toBe(file)
    options.onStage?.('checking')
    await nextTick()
    expect(text()).toContain('正在检查存储空间')
    options.onStage?.('reading')
    await nextTick()
    expect(text()).toContain('正在读取视频信息')
    options.onStage?.('saving')
    await nextTick()
    expect(text()).toContain('正在保存到本机')
    expect(text()).toContain('family.mp4')
    options.onStage?.('verifying')
    await nextTick()
    expect(text()).toContain('正在确认保存结果')

    finish(metadataFor(file))
    await flushPromises()
    expect(text()).toContain('已保存到本机')
    expect(text()).toContain('family.mp4')
    expect(text()).toContain(formatBirthdayVideoSize(file.size))
    expect(document.querySelector('[data-bvm-action="reimport"]')).toBeTruthy()
  })

  it('写入过程中禁止关闭管理弹层，避免未完成就离开', async () => {
    let finish!: (value: BirthdayVideoMetadata) => void
    importMock.mockReturnValue(new Promise<BirthdayVideoMetadata>((resolve) => { finish = resolve }))
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, new File(['video'], 'family.mp4', { type: 'video/mp4' }))
    await nextTick()
    ;(document.querySelector('.cl-sheet-cancel') as HTMLButtonElement).click()
    await nextTick()
    expect(wrapper.emitted('close')).toBeUndefined()
    finish(metadataFor(new File(['video'], 'family.mp4', { type: 'video/mp4' })))
    await flushPromises()
  })

  it('导入失败显示明确原因和重试入口，重试成功后恢复', async () => {
    const file = new File(['video'], 'family.mp4', { type: 'video/mp4' })
    importMock.mockRejectedValueOnce(new Error('本机可用存储空间不足：视频需要 5.0 MB。'))
    importMock.mockResolvedValueOnce(metadataFor(file))
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, file)
    await flushPromises()
    expect(text()).toContain('本机可用存储空间不足')
    expect(button('retry-import').textContent).toContain('重试')
    await click('retry-import')
    expect(importMock).toHaveBeenCalledTimes(2)
    expect(text()).toContain('已保存到本机')
    expect(text()).toContain('family.mp4')
  })

  it('非视频文件直接提示重新选择，不调用导入', async () => {
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }))
    await nextTick()
    expect(text()).toContain('请选择视频文件')
    expect(importMock).not.toHaveBeenCalled()
  })
})

describe('BirthdayVideoManager · MOV 兼容性与确认', () => {
  it('MOV 先提示兼容性，确认前不写入；确认后开始导入', async () => {
    const file = new File(['mov-video'], 'IMG_1234.MOV', { type: 'video/quicktime' })
    importMock.mockResolvedValue({ ...metadataFor(file), format: 'mov', mimeType: 'video/quicktime' })
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, file)
    await nextTick()
    expect(importMock).not.toHaveBeenCalled()
    expect(text()).toContain('MOV')
    expect(text()).toContain('H.264')
    expect(text()).toContain('兼容性')
    await click('confirm-import')
    expect(importMock).toHaveBeenCalledTimes(1)
    expect(text()).toContain('IMG_1234.MOV')
    expect(text()).toContain('已保存到本机')
  })

  it('MOV 兼容性提示可取消，取消后回到原来的空态', async () => {
    const wrapper = mounted()
    await flushPromises()
    await chooseFile(wrapper, new File(['mov-video'], 'IMG_1234.MOV', { type: 'video/quicktime' }))
    await nextTick()
    expect(document.querySelector('[data-bvm-action="cancel-import"]')).toBeTruthy()
    await click('cancel-import')
    expect(text()).toContain('还没有本地视频')
    expect(importMock).not.toHaveBeenCalled()
  })
})

describe('BirthdayVideoManager · 覆盖与删除', () => {
  it('已有视频时点重新导入先确认覆盖；确认后才打开文件选择器', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const wrapper = mounted()
    await flushPromises()
    const input = wrapper.get('input[type="file"]').element as HTMLInputElement
    const clickSpy = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    await click('reimport')
    expect(text()).toContain('替换')
    expect(clickSpy).not.toHaveBeenCalled()
    await click('confirm-reimport')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(text()).toContain('已保存到本机')
  })

  it('删除本地视频前确认；确认后仓库清空，原账本不受影响，并提示已删除', async () => {
    await birthdayVideoRepository.save(storedRecord())
    await db.transactions.put({ id: 'tx-keep', type: 'expense', amount: 100, categoryId: 'expense-0', date: '2026-12-17', note: '别动我', createdAt: 1, updatedAt: 1 })
    const wrapper = mounted()
    await flushPromises()
    await click('delete-video')
    expect(text()).toContain('确认删除')
    expect(await birthdayVideoRepository.get()).toBeDefined()
    await click('confirm-delete')
    expect(await birthdayVideoRepository.get()).toBeUndefined()
    expect(await db.transactions.get('tx-keep')).toMatchObject({ note: '别动我' })
    expect(text()).toContain('已删除本地视频')
    expect(text()).toContain('尚未保存本地视频')
    expect(button('select-video')).toBeTruthy()
  })

  it('取消删除不会动本地视频', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const wrapper = mounted()
    await flushPromises()
    await click('delete-video')
    await click('cancel-delete')
    expect(await birthdayVideoRepository.get()).toBeDefined()
    expect(text()).toContain('我们仨.mp4')
  })

  it('重新导入同一条视频用覆盖方式保存，仓库只留一份', async () => {
    await birthdayVideoRepository.save(storedRecord())
    const replacement = new File(['new-video-longer'], 'new.mp4', { type: 'video/mp4' })
    importMock.mockImplementation(async (file: File) => {
      await birthdayVideoRepository.save({ ...storedRecord({ blob: file, fileName: file.name, size: file.size, importedAt: 1_791_000_100_000 }), format: 'mp4' })
      return toBirthdayVideoMetadata((await birthdayVideoRepository.get())!)
    })
    const wrapper = mounted()
    await flushPromises()
    const input = wrapper.get('input[type="file"]').element as HTMLInputElement
    vi.spyOn(input, 'click').mockImplementation(() => undefined)
    await click('reimport')
    await click('confirm-reimport')
    await chooseFile(wrapper, replacement)
    await flushPromises()
    expect(await db.birthdayVideos.count()).toBe(1)
    expect((await birthdayVideoRepository.get())?.fileName).toBe('new.mp4')
    expect(text()).toContain('new.mp4')
  })
})
