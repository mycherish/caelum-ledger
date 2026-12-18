// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  BIRTHDAY_AUTO_SHOWN_KEY,
  BIRTHDAY_DATE,
  beijingDateKey,
  birthdayMode,
  hasBirthdayAutoShown,
  isBirthdayArchiveAvailable,
  isBirthdayDate,
  markBirthdayAutoShown,
  type BirthdayStorage,
} from '../../src/domain/birthday'

const at = (iso: string) => new Date(iso)

describe('生日日期（北京时间）', () => {
  it('按 Asia/Shanghai 取日历日，不依赖设备时区', () => {
    expect(beijingDateKey(at('2026-12-17T15:59:59.999Z'))).toBe('2026-12-17')
    expect(beijingDateKey(at('2026-12-17T16:00:00.000Z'))).toBe('2026-12-18')
    expect(beijingDateKey(at('2026-12-18T15:59:59.999Z'))).toBe('2026-12-18')
    expect(beijingDateKey(at('2026-12-18T16:00:00.000Z'))).toBe('2026-12-19')
  })

  it('只在 2026-12-17 这一天命中', () => {
    expect(isBirthdayDate(at('2026-12-16T15:59:59.999Z'))).toBe(false)
    expect(isBirthdayDate(at('2026-12-16T16:00:00.000Z'))).toBe(true)
    expect(isBirthdayDate(at('2026-12-17T15:59:59.999Z'))).toBe(true)
    expect(isBirthdayDate(at('2026-12-17T16:00:00.000Z'))).toBe(false)
    expect(isBirthdayDate(at('2027-12-17T04:00:00.000Z'))).toBe(false)
  })

  it('无效日期不会误触发', () => {
    expect(beijingDateKey(new Date('invalid'))).toBe('')
    expect(isBirthdayDate(new Date('invalid'))).toBe(false)
  })

  it('给出三种状态：today/entry/none', () => {
    expect(birthdayMode(at('2026-12-17T04:00:00.000Z'), false)).toBe('auto')
    expect(birthdayMode(at('2026-12-17T04:00:00.000Z'), true)).toBe('entry')
    expect(birthdayMode(at('2026-12-16T04:00:00.000Z'), false)).toBe('none')
  })

  it('生日从 12-18 零时起视为已过去；生日当天、之前和无效日期都不能提前显示贺卡', () => {
    expect(isBirthdayArchiveAvailable(at('2026-12-16T15:59:59.999Z'))).toBe(false)
    expect(isBirthdayArchiveAvailable(at('2026-12-17T04:00:00.000Z'))).toBe(false)
    expect(isBirthdayArchiveAvailable(at('2026-12-17T15:59:59.999Z'))).toBe(false)
    expect(isBirthdayArchiveAvailable(at('2026-12-17T16:00:00.000Z'))).toBe(true)
    expect(isBirthdayArchiveAvailable(at('2026-12-18T04:00:00.000Z'))).toBe(true)
    expect(isBirthdayArchiveAvailable(at('2027-12-17T04:00:00.000Z'))).toBe(true)
    expect(isBirthdayArchiveAvailable(new Date('invalid'))).toBe(false)
  })
})

describe('生日自动展示标记', () => {
  function memoryStorage(): BirthdayStorage & { value: string | null } {
    return {
      value: null,
      getItem(key: string) {
        return this.value
      },
      setItem(key: string, value: string) {
        this.value = key === BIRTHDAY_AUTO_SHOWN_KEY ? value : null
      },
    }
  }

  it('没有标记时为 false，写入后可读为 true', () => {
    const storage = memoryStorage()
    expect(hasBirthdayAutoShown(storage)).toBe(false)
    expect(markBirthdayAutoShown(storage)).toBe(true)
    expect(hasBirthdayAutoShown(storage)).toBe(true)
    expect(storage.value).toBe('1')
  })

  it('storage 缺失或读写抛错时安全退化为 false', () => {
    expect(hasBirthdayAutoShown(null)).toBe(false)
    expect(markBirthdayAutoShown(null)).toBe(false)

    const broken: BirthdayStorage = {
      getItem() { throw new Error('denied') },
      setItem() { throw new Error('denied') },
    }
    expect(hasBirthdayAutoShown(broken)).toBe(false)
    expect(markBirthdayAutoShown(broken)).toBe(false)
  })
})
