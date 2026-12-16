/** 生日视频的纯数据类型与展示规则；不读写 IndexedDB，也不触碰账本数据。 */

export const BIRTHDAY_VIDEO_ID = 'primary'
export type BirthdayVideoFormat = 'mp4' | 'mov' | 'other'

export interface BirthdayVideoMetadata {
  fileName: string
  mimeType: string
  size: number
  format: BirthdayVideoFormat
  importedAt: number
  durationSeconds: number | null
  width: number | null
  height: number | null
}

/** 数据库里实际持久化的形状：通常为 Blob，Safari 写入失败时回退为原始二进制。 */
export interface BirthdayVideoStoredRecord extends BirthdayVideoMetadata {
  id: typeof BIRTHDAY_VIDEO_ID
  blob: Blob | ArrayBuffer
}

/** 仓储对外返回的记录：读取后始终提供可生成 Object URL 的 Blob。 */
export interface BirthdayVideoRecord extends BirthdayVideoStoredRecord {
  blob: Blob
}

/** 视频就绪度：missing 未导入；invalid 有记录但 Blob 不可读或大小不一致；ready 可用。 */
export type BirthdayVideoReadiness = 'missing' | 'invalid' | 'ready'

/** 仅判断读回的数据能否作为视频 Blob 使用；与当天是否已展示的标记完全无关。 */
export function isReadableBirthdayVideoRecord(value: unknown): value is BirthdayVideoRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as { blob?: unknown; size?: unknown }
  const blob = record.blob as Partial<Blob> | null | undefined
  if (!blob || typeof blob !== 'object') return false
  if (typeof blob.slice !== 'function' || typeof blob.arrayBuffer !== 'function') return false
  if (typeof blob.size !== 'number' || !Number.isFinite(blob.size) || blob.size <= 0) return false
  return typeof record.size === 'number' && record.size === blob.size
}

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.mpg', '.mpeg', '.3gp', '.ts'])

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot).toLowerCase() : ''
}

function normalizedMime(type: string): string {
  return (type || '').split(';')[0].trim().toLowerCase()
}

export function getBirthdayVideoFormat(file: Pick<File, 'name' | 'type'>): BirthdayVideoFormat {
  const ext = extensionOf(file.name)
  const mime = normalizedMime(file.type)
  if (ext === '.mp4' || mime === 'video/mp4') return 'mp4'
  if (ext === '.mov' || mime === 'video/quicktime') return 'mov'
  return 'other'
}

export function isLikelyVideoFile(file: Pick<File, 'name' | 'type'>): boolean {
  if (normalizedMime(file.type).startsWith('video/')) return true
  return VIDEO_EXTENSIONS.has(extensionOf(file.name))
}

export function getBirthdayVideoMimeType(file: Pick<File, 'name' | 'type'>): string {
  const mime = normalizedMime(file.type)
  if (mime) return mime
  const format = getBirthdayVideoFormat(file)
  if (format === 'mp4') return 'video/mp4'
  if (format === 'mov') return 'video/quicktime'
  return 'application/octet-stream'
}

export function formatBirthdayVideoSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(1)} ${units[unit]}`
}

export function formatBirthdayVideoDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '时长未知'
  const total = Math.round(seconds)
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

export function toBirthdayVideoMetadata(record: BirthdayVideoRecord | BirthdayVideoStoredRecord): BirthdayVideoMetadata {
  const { blob: _blob, id: _id, ...metadata } = record
  return metadata
}
