// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { ensureBirthdayVideoStorageCapacity, importBirthdayVideo, probeBirthdayVideoFile } from '../../src/services/birthday-video-import'
import { BIRTHDAY_VIDEO_ID, type BirthdayVideoRecord } from '../../src/domain/birthday-video'

function file(name = 'family.mp4', type = 'video/mp4', content = 'video-bytes'): File {
  return new File([content], name, { type })
}

function deps(overrides: Record<string, unknown> = {}) {
  let saved: BirthdayVideoRecord | undefined
  return {
    saved: () => saved,
    get: async () => saved,
    save: vi.fn(async (record: BirthdayVideoRecord) => { saved = record }),
    remove: vi.fn(async () => { saved = undefined }),
    ensureCapacity: vi.fn(async () => undefined),
    probe: vi.fn(async () => ({ durationSeconds: 12, width: 1080, height: 1920 })),
    now: () => 1_700_000_000_000,
    persist: vi.fn(async () => true),
    ...overrides,
  }
}

describe('生日视频导入存储空间检查', () => {
  it('可用配额不足时给出带大小的明确提示', async () => {
    const estimate = async () => ({ quota: 100 * 1024 * 1024, usage: 95 * 1024 * 1024 })
    await expect(ensureBirthdayVideoStorageCapacity(10 * 1024 * 1024, estimate)).rejects.toThrow(/存储空间不足.*10\.0 MB.*5\.0 MB/)
  })

  it('配额充足或浏览器不提供估算时，不阻断导入', async () => {
    await expect(ensureBirthdayVideoStorageCapacity(10 * 1024 * 1024, async () => ({ quota: 100 * 1024 * 1024, usage: 10 * 1024 * 1024 }))).resolves.toBeUndefined()
    await expect(ensureBirthdayVideoStorageCapacity(10 * 1024 * 1024, async () => { throw new Error('unsupported') })).resolves.toBeUndefined()
    await expect(ensureBirthdayVideoStorageCapacity(10 * 1024 * 1024, async () => ({}))).resolves.toBeUndefined()
  })
})

describe('probeBirthdayVideoFile', () => {
  it('iOS 兼容：探测时短暂挂载到 DOM，失败后移除节点并释放 Object URL', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:probe') })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
    const nativeCreateElement = document.createElement.bind(document)
    let videoElement: HTMLVideoElement | undefined
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      const element = nativeCreateElement(tagName, options)
      if (tagName === 'video') videoElement = element as HTMLVideoElement
      return element
    }) as typeof document.createElement)
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
      expect(this.isConnected).toBe(true)
      queueMicrotask(() => this.dispatchEvent(new Event('error')))
    })

    await expect(probeBirthdayVideoFile(new Blob(['x'], { type: 'video/mp4' }))).rejects.toThrow(/MP4.*H\.264/)

    expect(load).toHaveBeenCalledTimes(2)
    expect(videoElement?.isConnected).toBe(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:probe')
    vi.restoreAllMocks()
  })
})

describe('importBirthdayVideo', () => {
  it('把原始 Blob 和元数据直接保存到本机，并报告处理阶段', async () => {
    const f = file()
    const d = deps()
    const stages: string[] = []
    const metadata = await importBirthdayVideo(f, {
      onStage: (stage) => stages.push(stage),
      hooks: { ...d, requestPersist: d.persist },
    })

    expect(stages).toEqual(['checking', 'reading', 'saving', 'verifying'])
    expect(d.ensureCapacity).toHaveBeenCalledWith(f.size)
    expect(d.probe).toHaveBeenCalledWith(f)
    expect(d.save).toHaveBeenCalledTimes(1)
    const saved = d.saved()!
    expect(saved.id).toBe(BIRTHDAY_VIDEO_ID)
    expect(saved.blob).toBe(f)
    expect(saved).toMatchObject({ fileName: 'family.mp4', mimeType: 'video/mp4', size: f.size, format: 'mp4', importedAt: 1_700_000_000_000, durationSeconds: 12, width: 1080, height: 1920 })
    expect(metadata).toMatchObject({ fileName: 'family.mp4', size: f.size, durationSeconds: 12 })
    expect('blob' in metadata).toBe(false)
    expect(d.persist).toHaveBeenCalledTimes(1)
  })

  it('识别 MOV 并保存用户原始扩展名与 MIME 信息', async () => {
    const d = deps()
    const metadata = await importBirthdayVideo(file('IMG_0001.MOV', 'video/quicktime'), { hooks: { ...d, requestPersist: d.persist } })
    expect(metadata).toMatchObject({ fileName: 'IMG_0001.MOV', mimeType: 'video/quicktime', format: 'mov' })
  })

  it('空文件、非视频文件在写入前被拒绝', async () => {
    const d = deps()
    await expect(importBirthdayVideo(new File([], 'empty.mp4', { type: 'video/mp4' }), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/空|有效/)
    await expect(importBirthdayVideo(file('photo.jpg', 'image/jpeg'), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/视频/)
    expect(d.save).not.toHaveBeenCalled()
  })

  it('配额估算抛错时显示原因且不写入', async () => {
    const d = deps({ ensureCapacity: vi.fn(async () => { throw new Error('存储空间不足：还差 4.0 MB') }) })
    await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow('存储空间不足：还差 4.0 MB')
    expect(d.save).not.toHaveBeenCalled()
  })

  it('读取媒体信息失败时给出兼容性提示且不写入', async () => {
    const d = deps({ probe: vi.fn(async () => { throw new Error('这个视频的编码无法读取，建议转成 MP4（H.264 + AAC）后重试。') }) })
    await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/MP4.*H\.264/)
    expect(d.save).not.toHaveBeenCalled()
  })

  it('IndexedDB 空间不足时给出明确的保存失败提示', async () => {
    const d = deps({ save: vi.fn(async () => { const error = new Error('quota'); error.name = 'QuotaExceededError'; throw error }) })
    await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/存储空间不足.*没有保存/)
  })

  it('底层存储报 UnknownError 时不把英文异常原样显示给用户', async () => {
    const d = deps({ save: vi.fn(async () => { const error = new Error('Error preparing Blob/File data to be stored in object store'); error.name = 'UnknownError'; throw error }) })
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/视频没能保存到本机.*已下载到本机/)
    } finally {
      log.mockRestore()
    }
  })

  it('保存后读回校验大小和内容；校验失败会显示错误', async () => {
    const d = deps({ get: async () => undefined })
    await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/校验失败/)
    const mismatch = deps({ get: async () => ({ id: BIRTHDAY_VIDEO_ID, blob: new Blob(['different-length']), fileName: 'family.mp4', mimeType: 'video/mp4', size: 999, format: 'mp4', importedAt: 1, durationSeconds: 1, width: 1, height: 1 } as BirthdayVideoRecord) })
    await expect(importBirthdayVideo(file(), { hooks: { ...mismatch, requestPersist: mismatch.persist } })).rejects.toThrow(/校验失败/)
  })

  it('保存后从本机读回并再次探测实际 Blob，确认视频资源有效', async () => {
    const d = deps()
    await importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })

    expect(d.probe).toHaveBeenCalledTimes(2)
    expect(d.probe.mock.calls[1][0]).toBe(d.saved()!.blob)
  })

  it('读回的 Blob 无法解码时按校验失败处理，不报告导入成功', async () => {
    const d = deps({
      probe: vi.fn().mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 }).mockRejectedValueOnce(new Error('decode failed')),
    })
    await expect(importBirthdayVideo(file(), { hooks: { ...d, requestPersist: d.persist } })).rejects.toThrow(/保存后校验失败/)
    expect(d.persist).not.toHaveBeenCalled()
  })

  it('保存后读回解码失败：首次导入不留下无法播放的坏记录', async () => {
    const d = deps({
      probe: vi.fn()
        .mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 })
        .mockRejectedValueOnce(new Error('decode failed')),
    })

    await expect(importBirthdayVideo(file('new.mp4', 'video/mp4', 'new-video-bytes'), {
      hooks: { ...d, requestPersist: d.persist },
    })).rejects.toThrow(/保存后校验失败/)

    expect(d.saved()).toBeUndefined()
    expect(d.persist).not.toHaveBeenCalled()
  })

  it('保存后读回解码失败：替换导入恢复原来的可用视频和原始字节', async () => {
    const d = deps()
    const oldFile = file('old.mp4', 'video/mp4', 'old-video-bytes')
    const newFile = file('new.mp4', 'video/mp4', 'new-video-bytes-longer')
    await importBirthdayVideo(oldFile, { hooks: { ...d, requestPersist: d.persist } })
    const oldRecord = d.saved()!
    const probe = vi.fn()
      .mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 })
      .mockRejectedValueOnce(new Error('decode failed'))

    await expect(importBirthdayVideo(newFile, {
      hooks: { ...d, probe, requestPersist: d.persist },
    })).rejects.toThrow(/保存后校验失败/)

    expect(d.save).toHaveBeenCalledTimes(3)
    expect(d.saved()).toBe(oldRecord)
    expect(d.saved()?.fileName).toBe('old.mp4')
    expect(new TextDecoder().decode(await d.saved()!.blob.arrayBuffer())).toBe('old-video-bytes')
    expect(d.persist).toHaveBeenCalledTimes(1)
  })

  it('保存后校验失败且回滚也失败时，明确告知没有恢复原视频', async () => {
    const d = deps()
    await importBirthdayVideo(file('old.mp4', 'video/mp4', 'old-video-bytes'), {
      hooks: { ...d, requestPersist: d.persist },
    })
    const save = vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('rollback write failed'))
    const probe = vi.fn()
      .mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 })
      .mockRejectedValueOnce(new Error('decode failed'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)

    try {
      await expect(importBirthdayVideo(file('new.mp4', 'video/mp4', 'new-video-bytes'), {
        hooks: { ...d, save, probe, requestPersist: d.persist },
      })).rejects.toThrow(/未能恢复原视频/)
    } finally {
      log.mockRestore()
    }

    expect(save).toHaveBeenCalledTimes(2)
    expect(d.persist).toHaveBeenCalledTimes(1)
  })

  it('persist() 不可用或拒绝不影响成功的导入结果', async () => {
    const d = deps({ requestPersist: vi.fn(async () => { throw new Error('denied') }) })
    const metadata = await importBirthdayVideo(file(), { hooks: { ...d } })
    expect(metadata.fileName).toBe('family.mp4')
  })
})
