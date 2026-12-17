export function localDate(date = new Date()): string {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function monthKey(date: string): string { return date.slice(0, 7) }

export function monthLabel(key: string): string {
  const [y, m] = key.split('-')
  return `${y}年${Number(m)}月`
}

/** 当前本地月份，形如 2026-12 */
export function currentMonthKey(today = localDate()): string { return monthKey(today) }

/**
 * 月份偏移：'2026-01' + (-1) → '2025-12'。
 * 用本地 Date 的跨年/负月归一化能力；day 固定为 1，避免「1 月 31 日 + 1 月」被钉到 3 月。
 */
export function shiftMonthKey(key: string, delta: number): string {
  const matched = /^(\d{4})-(\d{2})$/.exec(key)
  const month = matched ? Number(matched[2]) : 0
  if (!matched || month < 1 || month > 12) throw new Error(`非法的月份键：${key}`)
  const date = new Date(Number(matched[1]), month - 1 + delta, 1)
  const year = date.getFullYear()
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0')
  return `${year}-${nextMonth}`
}

export function isValidLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function isFutureLocalDate(value: string, today = localDate()): boolean {
  return isValidLocalDate(value) && value > today
}

export function isValidLocalTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function localTime(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}
