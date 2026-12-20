import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { birthdayVideoRepository } from '../../src/repositories/birthday-video'
import { db } from '../../src/repositories/db'
import { BIRTHDAY_VIDEO_ID, type BirthdayVideoRecord, type BirthdayVideoStoredRecord } from '../../src/domain/birthday-video'
import { restoreWithPreview } from '../restore-with-preview'
import { importBirthdayVideo } from '../../src/services/birthday-video-import'

const DB_NAME = 'caelum-ledger'

async function memoryOf(blob: Blob): Promise<string> {
  return new TextDecoder().decode(await blob.arrayBuffer())
}

function record(overrides: Partial<BirthdayVideoRecord> = {}): BirthdayVideoRecord {
  return {
    id: BIRTHDAY_VIDEO_ID,
    blob: new Blob(['first-video'], { type: 'video/mp4' }),
    fileName: '一家三口.mp4',
    mimeType: 'video/mp4',
    size: 11,
    format: 'mp4',
    importedAt: 1_700_000_000_000,
    durationSeconds: 9,
    width: 1080,
    height: 1920,
    ...overrides,
  }
}

beforeAll(async () => {
  await db.close()
  await Dexie.delete(DB_NAME)

  // 模拟已存在的 v1 数据库：有真实历史账单，没有生日视频表。
  const legacy = new Dexie(DB_NAME)
  legacy.version(1).stores({
    transactions: 'id, type, categoryId, date, [date+type]',
    categories: 'id, type, sortOrder, isActive',
    settings: 'key',
  })
  await legacy.open()
  await legacy.table('transactions').add({
    id: 'legacy-1', type: 'expense', amount: 1280, categoryId: 'expense-0',
    date: '2026-12-10', note: '旧账留着', createdAt: 1, updatedAt: 1,
  })
  legacy.close()

  await db.open()
  // 升级不能顺手清掉 v1 的表。
  await db.categories.clear()
  await db.settings.clear()
})

afterEach(async () => {
  await db.birthdayVideos.clear()
})

afterAll(() => { db.close() })

describe('Dexie v5 升级与生日视频仓储', () => {
  it('从 v1 升到 v5：新增生日视频表与新字段索引，原账单不丢', async () => {
    expect(db.verno).toBe(6)
    expect(await db.refunds.count()).toBe(0)
    expect(db.tables.map((table) => table.name)).toEqual(expect.arrayContaining(['transactions', 'categories', 'settings', 'birthdayVideos']))
    expect(await db.transactions.get('legacy-1')).toMatchObject({ amount: 1280, note: '旧账留着' })
  })

  it('按固定主键保存 Blob 与元数据，读取后可还原原始字节', async () => {
    const input = record()
    await birthdayVideoRepository.save(input)
    const stored = await birthdayVideoRepository.get()
    expect(stored).toBeDefined()
    expect(stored!.id).toBe(BIRTHDAY_VIDEO_ID)
    expect(stored!.blob).toBeInstanceOf(Blob)
    expect(stored!.blob.size).toBe(11)
    expect(stored!.blob.type).toBe('video/mp4')
    expect(await memoryOf(stored!.blob)).toBe('first-video')
    expect(stored).toMatchObject({ fileName: '一家三口.mp4', size: 11, format: 'mp4', importedAt: 1_700_000_000_000, durationSeconds: 9, width: 1080, height: 1920 })
  })

  it('视频就绪状态独立于展示标记：未导入 missing、有效 ready、数据不一致 invalid', async () => {
    expect(await birthdayVideoRepository.getReadiness()).toBe('missing')
    await birthdayVideoRepository.save(record())
    expect(await birthdayVideoRepository.getReadiness()).toBe('ready')

    await db.birthdayVideos.put({ ...record(), blob: new Blob(['x'], { type: 'video/mp4' }), size: 999 })
    expect(await birthdayVideoRepository.getReadiness()).toBe('invalid')

    await birthdayVideoRepository.remove()
    expect(await birthdayVideoRepository.getReadiness()).toBe('missing')
  })

  it('Blob 字节实际读取失败时判为 invalid，不把有记录误当就绪', async () => {
    const unreadable = {
      ...record({ size: 5 }),
      blob: {
        size: 5, type: 'video/mp4',
        arrayBuffer: async () => new ArrayBuffer(5),
        slice: () => ({ arrayBuffer: async () => { throw new Error('read failed') } }),
      },
    }
    const get = vi.spyOn(db.birthdayVideos, 'get').mockResolvedValueOnce(unreadable as unknown as BirthdayVideoStoredRecord)
    try {
      expect(await birthdayVideoRepository.getReadiness()).toBe('invalid')
    } finally {
      get.mockRestore()
    }
  })

  it('元数据接口不返回 Blob，列表信息足够渲染管理界面', async () => {
    await birthdayVideoRepository.save(record())
    const metadata = await birthdayVideoRepository.getMetadata()
    expect(metadata).toMatchObject({ fileName: '一家三口.mp4', mimeType: 'video/mp4', size: 11, format: 'mp4' })
    expect(metadata && 'blob' in metadata).toBe(false)
  })

  it('重新导入用 put 替换同一个主键，只保留一份视频副本', async () => {
    await birthdayVideoRepository.save(record())
    const replacement = record({ blob: new Blob(['second-video-longer'], { type: 'video/quicktime' }), fileName: '新的.mov', mimeType: 'video/quicktime', format: 'mov', size: 19, importedAt: 1_700_000_000_100 })
    await birthdayVideoRepository.save(replacement)
    expect(await db.birthdayVideos.count()).toBe(1)
    const stored = await birthdayVideoRepository.get()
    expect(stored).toMatchObject({ fileName: '新的.mov', format: 'mov', size: 19, importedAt: 1_700_000_000_100 })
    expect(await memoryOf(stored!.blob)).toBe('second-video-longer')
  })

  it('删除本地视频不会动历史账本或另一张表', async () => {
    await birthdayVideoRepository.save(record())
    await birthdayVideoRepository.remove()
    expect(await birthdayVideoRepository.get()).toBeUndefined()
    expect(await birthdayVideoRepository.getMetadata()).toBeNull()
    expect(await db.transactions.get('legacy-1')).toBeDefined()
  })

  it('恢复账本 JSON 不会覆盖或删除生日视频', async () => {
    await birthdayVideoRepository.save(record())
    await restoreWithPreview({ format: 'caelum-ledger-backup', schemaVersion: 1, exportedAt: new Date().toISOString(), transactions: [], categories: [], settings: [] })
    expect(await db.transactions.count()).toBe(0)
    expect(await birthdayVideoRepository.getMetadata()).not.toBeNull()
  })

  it('Safari 拒绝写入 Blob 时回退保存原始字节，读取时仍还原为可播放的 Blob', async () => {
    const input = record({ blob: new Blob(['safari-video'], { type: 'video/mp4' }), size: 12 })
    const originalPut = db.birthdayVideos.put.bind(db.birthdayVideos)
    const put = vi.spyOn(db.birthdayVideos, 'put').mockImplementation(((value: BirthdayVideoStoredRecord, key?: string) => {
      if (value.blob instanceof Blob) {
        const error = new Error('Error preparing Blob/File data to be stored in object store')
        error.name = 'UnknownError'
        return Promise.reject(error)
      }
      return originalPut(value, key)
    }) as typeof db.birthdayVideos.put)

    try {
      await birthdayVideoRepository.save(input)
      expect(put).toHaveBeenCalledTimes(2)
      const raw = await db.birthdayVideos.get(BIRTHDAY_VIDEO_ID)
      expect(raw?.blob).toBeInstanceOf(ArrayBuffer)
      expect(await memoryOf(new Blob([raw?.blob as ArrayBuffer]))).toBe('safari-video')

      const restored = await birthdayVideoRepository.get()
      expect(restored?.blob).toBeInstanceOf(Blob)
      expect(restored?.blob.type).toBe('video/mp4')
      expect(await memoryOf(restored!.blob)).toBe('safari-video')
      expect(await birthdayVideoRepository.getMetadata()).toMatchObject({ fileName: '一家三口.mp4', size: 12, durationSeconds: 9 })
    } finally {
      put.mockRestore()
    }
  })

  it('保存后校验失败会真实回滚 IndexedDB：替换恢复旧视频，首次失败不留坏记录', async () => {
    const fastHooks = { ensureCapacity: async () => undefined, requestPersist: async () => true }
    await importBirthdayVideo(new File(['old-video-bytes'], 'old.mp4', { type: 'video/mp4' }), {
      hooks: { ...fastHooks, probe: async () => ({ durationSeconds: 9, width: 1080, height: 1920 }) },
    })
    expect((await birthdayVideoRepository.get())?.fileName).toBe('old.mp4')

    const failedReplacementProbe = vi.fn()
      .mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 })
      .mockRejectedValueOnce(new Error('saved copy failed to decode'))
    await expect(importBirthdayVideo(new File(['new-video-bytes-longer'], 'new.mp4', { type: 'video/mp4' }), {
      hooks: { ...fastHooks, probe: failedReplacementProbe },
    })).rejects.toThrow(/保存后校验失败/)

    const restored = await birthdayVideoRepository.get()
    expect(restored?.fileName).toBe('old.mp4')
    expect(await memoryOf(restored!.blob)).toBe('old-video-bytes')

    await birthdayVideoRepository.remove()
    const failedFirstProbe = vi.fn()
      .mockResolvedValueOnce({ durationSeconds: 12, width: 1080, height: 1920 })
      .mockRejectedValueOnce(new Error('saved copy failed to decode'))
    await expect(importBirthdayVideo(new File(['bad-video-bytes'], 'bad.mp4', { type: 'video/mp4' }), {
      hooks: { ...fastHooks, probe: failedFirstProbe },
    })).rejects.toThrow(/保存后校验失败/)
    expect(await birthdayVideoRepository.get()).toBeUndefined()
  })
})
