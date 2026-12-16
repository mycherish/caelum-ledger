import { db } from './db'
import {
  BIRTHDAY_VIDEO_ID,
  isReadableBirthdayVideoRecord,
  type BirthdayVideoMetadata,
  type BirthdayVideoReadiness,
  type BirthdayVideoRecord,
  type BirthdayVideoStoredRecord,
} from '../domain/birthday-video'

const SAFARI_BLOB_STORE_ERROR = /Error preparing Blob\/File data to be stored in object store/i

function isSafariBlobStoreFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const message = (error as { message?: unknown }).message
  return typeof message === 'string' && SAFARI_BLOB_STORE_ERROR.test(message)
}

function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error ?? new Error('读取视频数据失败'))
    reader.readAsArrayBuffer(blob)
  })
}

function isBlobValue(value: unknown): value is Blob {
  if (!value || typeof value !== 'object') return false
  const blob = value as Blob
  return typeof blob.arrayBuffer === 'function' && typeof blob.slice === 'function' && typeof blob.size === 'number' && typeof blob.type === 'string'
}

function isArrayBufferValue(value: unknown): value is ArrayBuffer {
  return value instanceof ArrayBuffer || Object.prototype.toString.call(value) === '[object ArrayBuffer]'
}

function restoreRecord(stored: BirthdayVideoStoredRecord): BirthdayVideoRecord {
  if (isBlobValue(stored.blob)) return stored as BirthdayVideoRecord
  if (isArrayBufferValue(stored.blob)) {
    return { ...stored, blob: new Blob([stored.blob], { type: stored.mimeType || 'application/octet-stream' }) }
  }
  // 测试环境 fake-indexeddb 会把 Blob 变成无方法的占位对象；真实浏览器读到的是 Blob。
  if (stored.blob && typeof stored.blob === 'object') return stored as BirthdayVideoRecord
  throw new Error('本机生日视频数据不可读取，请重新导入。')
}

/**
 * 生日视频只使用固定主键 `primary`。重新导入是覆盖同一条记录，不会产生多份副本。
 * 视频 Blob 永远不进入 transactions / settings 或账本备份。
 */
export const birthdayVideoRepository = {
  get: async (): Promise<BirthdayVideoRecord | undefined> => {
    const stored = await db.birthdayVideos.get(BIRTHDAY_VIDEO_ID)
    return stored ? restoreRecord(stored) : undefined
  },

  getMetadata: async (): Promise<BirthdayVideoMetadata | null> => {
    const stored = await db.birthdayVideos.get(BIRTHDAY_VIDEO_ID)
    if (!stored) return null
    const { blob: _blob, id: _id, ...metadata } = stored
    return metadata
  },

  /** 只读就绪度，不写任何展示标记；数据损坏/不可还原视为 invalid。 */
  getReadiness: async (): Promise<BirthdayVideoReadiness> => {
    const stored = await db.birthdayVideos.get(BIRTHDAY_VIDEO_ID)
    if (!stored) return 'missing'
    try {
      const record = restoreRecord(stored)
      if (!isReadableBirthdayVideoRecord(record)) return 'invalid'
      // 真正读一个字节，避免只有 Blob 外壳或底层数据已不可读时仍被当作就绪。
      const sample = await record.blob.slice(0, 1).arrayBuffer()
      return sample.byteLength === 1 ? 'ready' : 'invalid'
    } catch {
      return 'invalid'
    }
  },

  save: async (record: BirthdayVideoRecord): Promise<void> => {
    if (!isBlobValue(record.blob)) throw new Error('生日视频数据无效')
    if (record.blob.size !== record.size) throw new Error('生日视频大小与文件不一致')
    try {
      await db.birthdayVideos.put({ ...record, id: BIRTHDAY_VIDEO_ID })
    } catch (error) {
      if (!isSafariBlobStoreFailure(error)) throw error
      // iOS Safari 有时无法把相册选出的 File/Blob 写入 IndexedDB（UnknownError），
      // 改存同一份视频的原始字节；读取时还原为 Blob，播放链路保持不变。
      let bytes: ArrayBuffer
      try { bytes = await readBlobBytes(record.blob) } catch {
        throw new Error('读不到所选视频的数据。请确认视频已下载到本机后再试。')
      }
      if (bytes.byteLength !== record.size) throw new Error('生日视频大小与文件不一致')
      await db.birthdayVideos.put({ ...record, id: BIRTHDAY_VIDEO_ID, blob: bytes })
    }
  },

  remove: (): Promise<void> => db.birthdayVideos.delete(BIRTHDAY_VIDEO_ID),
}
