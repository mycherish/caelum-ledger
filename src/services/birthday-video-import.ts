import {
  BIRTHDAY_VIDEO_ID,
  formatBirthdayVideoSize,
  getBirthdayVideoFormat,
  getBirthdayVideoMimeType,
  isLikelyVideoFile,
  isReadableBirthdayVideoRecord,
  toBirthdayVideoMetadata,
  type BirthdayVideoMetadata,
  type BirthdayVideoRecord,
} from '../domain/birthday-video'
import { birthdayVideoRepository } from '../repositories/birthday-video'

export type BirthdayVideoImportStage = 'checking' | 'reading' | 'saving' | 'verifying'

export interface BirthdayVideoProbeResult {
  durationSeconds: number | null
  width: number | null
  height: number | null
}

export interface BirthdayVideoImportHooks {
  probe: (blob: Blob) => Promise<BirthdayVideoProbeResult>
  ensureCapacity: (fileSize: number) => Promise<void>
  save: (record: BirthdayVideoRecord) => Promise<void>
  get: () => Promise<BirthdayVideoRecord | undefined>
  remove: () => Promise<void>
  now: () => number
  requestPersist: () => Promise<unknown>
}

export interface BirthdayVideoImportOptions {
  onStage?: (stage: BirthdayVideoImportStage) => void
  /** 仅测试注入；正式界面不传。 */
  hooks?: Partial<BirthdayVideoImportHooks>
}

export interface StorageEstimateLike { quota?: number; usage?: number }

/** 配额 API 在部分浏览器不可用或可能抛错；能读到时才作为提前拦截依据。 */
export async function ensureBirthdayVideoStorageCapacity(
  fileSize: number,
  estimate: () => Promise<StorageEstimateLike> = () => navigator.storage.estimate(),
): Promise<void> {
  let info: StorageEstimateLike | undefined
  try { info = await estimate() } catch { return }
  const quota = info?.quota
  const usage = info?.usage
  if (typeof quota !== 'number' || typeof usage !== 'number' || !Number.isFinite(quota) || !Number.isFinite(usage) || quota <= 0) return
  const available = Math.max(0, quota - usage)
  if (available < fileSize) {
    throw new Error(`本机可用存储空间不足：视频需要 ${formatBirthdayVideoSize(fileSize)}，当前约剩 ${formatBirthdayVideoSize(available)}。请清理空间后再试。`)
  }
}

function timeoutError(): Error {
  return new Error('读取视频信息超时。请确认视频已下载到本机，然后重试。')
}

function compatibilityError(): Error {
  return new Error('这个视频的编码无法读取，可能格式不兼容。建议导出为 MP4（H.264 + AAC）后重试。')
}

/** 只读取元数据并在读取后立即 revoke 探测用的 Object URL，不把整个文件读进 ArrayBuffer。 */
export function probeBirthdayVideoFile(blob: Blob, timeoutMs = 12000): Promise<BirthdayVideoProbeResult> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
      reject(new Error('当前浏览器无法读取视频信息，请换用 Safari 或 Chrome 后重试。'))
      return
    }
    const url = URL.createObjectURL(blob)
    const video = document.createElement('video')
    let settled = false
    let timer: number | undefined
    const cleanup = () => {
      if (timer !== undefined) window.clearTimeout(timer)
      video.removeEventListener('loadedmetadata', onLoaded)
      video.removeEventListener('error', onError)
      video.removeAttribute('src')
      try { video.load() } catch { /* 清理探测元素失败不影响已得到的结论 */ }
      video.remove()
      URL.revokeObjectURL(url)
    }
    const finish = (complete: () => void) => {
      if (settled) return
      settled = true
      cleanup()
      complete()
    }
    const onLoaded = () => {
      const width = video.videoWidth > 0 ? video.videoWidth : null
      const height = video.videoHeight > 0 ? video.videoHeight : null
      if (!width || !height) {
        finish(() => reject(new Error('这个文件里没有可播放的视频画面，请换一个 MP4 视频。')))
        return
      }
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null
      finish(() => resolve({ durationSeconds: duration, width, height }))
    }
    const onError = () => finish(() => reject(compatibilityError()))
    timer = window.setTimeout(() => finish(() => reject(timeoutError())), timeoutMs)
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true
    // iOS Safari 对未挂载到文档的 video 可能不加载元数据；短暂挂载为不可见的 1px 媒体节点。
    video.setAttribute('playsinline', '')
    video.setAttribute('aria-hidden', 'true')
    video.tabIndex = -1
    Object.assign(video.style, {
      position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none',
    })
    video.addEventListener('loadedmetadata', onLoaded)
    video.addEventListener('error', onError)
    document.body?.appendChild(video)
    video.src = url
    video.load()
  })
}

export async function requestBirthdayVideoPersistence(): Promise<boolean | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') return null
    return await navigator.storage.persist()
  } catch {
    return null
  }
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const value = error as { name?: unknown; message?: unknown }
  return value.name === 'QuotaExceededError' || (typeof value.message === 'string' && /quota/i.test(value.message))
}

function safeDimension(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null
}

export async function importBirthdayVideo(file: File, options: BirthdayVideoImportOptions = {}): Promise<BirthdayVideoMetadata> {
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('这个视频文件是空的，请重新选择。')
  if (!isLikelyVideoFile(file)) throw new Error('请选择视频文件（MP4 或 MOV）。')

  const hooks: BirthdayVideoImportHooks = {
    probe: options.hooks?.probe ?? probeBirthdayVideoFile,
    ensureCapacity: options.hooks?.ensureCapacity ?? ensureBirthdayVideoStorageCapacity,
    save: options.hooks?.save ?? birthdayVideoRepository.save,
    get: options.hooks?.get ?? birthdayVideoRepository.get,
    remove: options.hooks?.remove ?? birthdayVideoRepository.remove,
    now: options.hooks?.now ?? Date.now,
    requestPersist: options.hooks?.requestPersist ?? requestBirthdayVideoPersistence,
  }
  const report = (stage: BirthdayVideoImportStage) => options.onStage?.(stage)

  report('checking')
  await hooks.ensureCapacity(file.size)
  report('reading')
  const probe = await hooks.probe(file)
  report('saving')
  // 保存会覆盖固定主键 primary。先快照旧记录，保存后的任何校验失败都恢复它；
  // 若还没有旧记录，失败时则删除刚写入的坏记录。
  let previous: BirthdayVideoRecord | undefined
  try {
    previous = await hooks.get()
  } catch (error) {
    console.error('Failed to snapshot existing birthday video before import:', error)
    throw new Error('无法读取现有本地视频，尚未替换，请重试。')
  }
  const format = getBirthdayVideoFormat(file)
  const record: BirthdayVideoRecord = {
    id: BIRTHDAY_VIDEO_ID,
    blob: file,
    fileName: file.name,
    mimeType: getBirthdayVideoMimeType(file),
    size: file.size,
    format,
    importedAt: hooks.now(),
    durationSeconds: typeof probe.durationSeconds === 'number' && Number.isFinite(probe.durationSeconds) && probe.durationSeconds > 0 ? probe.durationSeconds : null,
    width: safeDimension(probe.width),
    height: safeDimension(probe.height),
  }
  try {
    await hooks.save(record)
  } catch (error) {
    if (isQuotaError(error)) throw new Error('设备存储空间不足，视频没有保存。请清理空间后重试。')
    if (error instanceof Error && /[\u3400-\u9fff]/.test(error.message)) throw error
    console.error('Failed to store birthday video:', error)
    throw new Error('视频没能保存到本机，请重试。如果仍失败，请确认视频已下载到本机，或换一段较短的 MP4 后再试。')
  }

  report('verifying')
  let verified: BirthdayVideoRecord | undefined
  try {
    const saved = await hooks.get()
    if (!saved || saved.size !== file.size || !isReadableBirthdayVideoRecord(saved)) {
      throw new Error('读回的视频缺失、大小不符或不可读取')
    }
    // 读回后再次探测实际 Blob：仅在保存前能播、但落盘字节不可读时也不能算成功。
    const playback = await hooks.probe(saved.blob)
    if (!playback || !(playback.width && playback.width > 0) || !(playback.height && playback.height > 0)) {
      throw new Error('没有可播放的视频画面')
    }
    verified = saved
  } catch {
    try {
      if (previous) await hooks.save(previous)
      else await hooks.remove()
    } catch (rollbackError) {
      console.error('Failed to restore birthday video after verification failure:', rollbackError)
      throw new Error(previous
        ? '视频保存后校验失败，且未能恢复原视频。请在「设置 → 生日彩蛋管理」检查并重新导入。'
        : '视频保存后校验失败，且未能清理未通过校验的视频。请在「设置 → 生日彩蛋管理」检查并重新导入。')
    }
    throw new Error('视频保存后校验失败，已恢复原状态，请重新导入。')
  }
  try { await hooks.requestPersist() } catch { /* 系统拒绝也不影响已保存的 Blob */ }
  return toBirthdayVideoMetadata(verified!)
}
