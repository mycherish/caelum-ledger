/**
 * 2026-12-17 生日彩蛋的日期与「当天首次自动展示」标记。
 * 纯函数，不读写账本数据库；状态只有一个 localStorage 标记。
 */

export const BIRTHDAY_DATE = '2026-12-17'
export const BIRTHDAY_AUTO_SHOWN_KEY = `caelum.birthday.${BIRTHDAY_DATE}.auto-shown`

export interface BirthdayStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type BirthdayMode = 'none' | 'auto' | 'entry'

const beijingDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** 取北京时间（Asia/Shanghai）的日历日，形如 2026-12-17。设备时区不影响结果。 */
export function beijingDateKey(now: Date | number = new Date()): string {
  const date = typeof now === 'number' ? new Date(now) : now
  if (Number.isNaN(date.getTime())) return ''
  const parts = beijingDay.formatToParts(date)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function isBirthdayDate(now: Date | number = new Date()): boolean {
  return beijingDateKey(now) === BIRTHDAY_DATE
}

/** 北京时间的生日次日起，同一张生日贺卡仍作为常驻入口提供；生日当天及之前不可提前显示。 */
export function isBirthdayArchiveAvailable(now: Date | number = new Date()): boolean {
  const date = beijingDateKey(now)
  return date !== '' && date > BIRTHDAY_DATE
}

/** none：不是生日；auto：生日当天且还没自动展示；entry：当天已展示过，只留手动入口。 */
export function birthdayMode(now: Date | number, autoShown: boolean): BirthdayMode {
  if (!isBirthdayDate(now)) return 'none'
  return autoShown ? 'entry' : 'auto'
}

export function hasBirthdayAutoShown(storage: BirthdayStorage | null | undefined): boolean {
  if (!storage) return false
  try {
    return storage.getItem(BIRTHDAY_AUTO_SHOWN_KEY) === '1'
  } catch {
    return false
  }
}

export function markBirthdayAutoShown(storage: BirthdayStorage | null | undefined): boolean {
  if (!storage) return false
  try {
    storage.setItem(BIRTHDAY_AUTO_SHOWN_KEY, '1')
    return true
  } catch {
    return false
  }
}
