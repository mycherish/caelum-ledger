// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  BIRTHDAY_VIDEO_ID,
  formatBirthdayVideoDuration,
  formatBirthdayVideoSize,
  getBirthdayVideoFormat,
  isLikelyVideoFile,
  isReadableBirthdayVideoRecord,
  toBirthdayVideoMetadata,
  type BirthdayVideoRecord,
} from '../../src/domain/birthday-video'

describe('生日视频文件信息', () => {
  it('识别 MP4 与 MOV，优先把 MP4 标为推荐格式', () => {
    expect(getBirthdayVideoFormat({ name: 'family.mp4', type: 'video/mp4' })).toBe('mp4')
    expect(getBirthdayVideoFormat({ name: 'family.MP4', type: '' })).toBe('mp4')
    expect(getBirthdayVideoFormat({ name: 'IMG_1234.MOV', type: 'video/quicktime' })).toBe('mov')
    expect(getBirthdayVideoFormat({ name: 'clip.MOV', type: '' })).toBe('mov')
  })

  it('其他视频格式不会被误当成 MP4', () => {
    expect(getBirthdayVideoFormat({ name: 'clip.webm', type: 'video/webm' })).toBe('other')
    expect(getBirthdayVideoFormat({ name: 'clip.avi', type: 'video/x-msvideo' })).toBe('other')
    expect(getBirthdayVideoFormat({ name: 'photo.jpg', type: 'image/jpeg' })).toBe('other')
  })

  it('能区分视频文件与普通文件，空 MIME 时看扩展名', () => {
    expect(isLikelyVideoFile({ name: 'family.mp4', type: '' })).toBe(true)
    expect(isLikelyVideoFile({ name: 'clip.mov', type: 'application/octet-stream' })).toBe(true)
    expect(isLikelyVideoFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false)
    expect(isLikelyVideoFile({ name: 'notes.txt', type: 'text/plain' })).toBe(false)
  })

  it('展示文件大小时保留可读单位', () => {
    expect(formatBirthdayVideoSize(0)).toBe('0 B')
    expect(formatBirthdayVideoSize(512)).toBe('512 B')
    expect(formatBirthdayVideoSize(1024)).toBe('1.0 KB')
    expect(formatBirthdayVideoSize(12.3 * 1024 * 1024)).toBe('12.3 MB')
    expect(formatBirthdayVideoSize(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB')
  })

  it('未知或非法时长不显示成 NaN', () => {
    expect(formatBirthdayVideoDuration(73.6)).toBe('1:14')
    expect(formatBirthdayVideoDuration(5)).toBe('0:05')
    expect(formatBirthdayVideoDuration(null)).toBe('时长未知')
    expect(formatBirthdayVideoDuration(Number.NaN)).toBe('时长未知')
  })

  it('取出元数据时不把 Blob 拷进元数据对象', () => {
    const record: BirthdayVideoRecord = {
      id: BIRTHDAY_VIDEO_ID, blob: new Blob(['video'], { type: 'video/mp4' }),
      fileName: '我们仨.mp4', mimeType: 'video/mp4', size: 5, format: 'mp4',
      importedAt: 1700000000000, durationSeconds: 18, width: 1080, height: 1920,
    }
    const metadata = toBirthdayVideoMetadata(record)
    expect(metadata).toEqual({
      fileName: '我们仨.mp4', mimeType: 'video/mp4', size: 5, format: 'mp4',
      importedAt: 1700000000000, durationSeconds: 18, width: 1080, height: 1920,
    })
    expect('blob' in metadata).toBe(false)
    expect('id' in metadata).toBe(false)
  })
})

describe('生日视频记录是否可用', () => {
  const valid: BirthdayVideoRecord = {
    id: BIRTHDAY_VIDEO_ID, blob: new Blob(['video'], { type: 'video/mp4' }),
    fileName: '我们仨.mp4', mimeType: 'video/mp4', size: 5, format: 'mp4',
    importedAt: 1700000000000, durationSeconds: 18, width: 1080, height: 1920,
  }

  it('只有非空可读的 Blob 且大小与元数据一致才算就绪', () => {
    expect(isReadableBirthdayVideoRecord(valid)).toBe(true)
    expect(isReadableBirthdayVideoRecord(null)).toBe(false)
    expect(isReadableBirthdayVideoRecord(undefined)).toBe(false)
    expect(isReadableBirthdayVideoRecord({ ...valid, blob: new Blob([]), size: 0 })).toBe(false)
    expect(isReadableBirthdayVideoRecord({ ...valid, size: 999 })).toBe(false)
    expect(isReadableBirthdayVideoRecord({ ...valid, blob: { size: 5 } as unknown as Blob })).toBe(false)
    expect(isReadableBirthdayVideoRecord({ ...valid, blob: new ArrayBuffer(5) as unknown as Blob })).toBe(false)
  })
})
