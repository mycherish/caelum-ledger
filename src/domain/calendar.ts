import { localDate } from './date'
import { summarize } from './statistics'

type Row = Parameters<typeof summarize>[0][number] & { date: string }

export function dailyLedger<T extends Row>(rows: readonly T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const list = groups.get(row.date)
    if (list) list.push(row)
    else groups.set(row.date, [row])
  }
  const days = [...groups].map(([date, items]) => ({ date, items, ...summarize(items) }))
  const levels = [...new Set(days.map(day => day.gross).filter(Boolean))].sort((a, b) => a - b)
  return new Map(days.map(day => {
    const rank = levels.indexOf(day.gross)
    const heat = rank < 0 ? 0 : levels.length === 1 ? 2 : 1 + Math.round(2 * rank / (levels.length - 1))
    return [day.date, { ...day, heat }]
  }))
}

export function offsetDay(key: string, shift: number) {
  const [y, m, d] = key.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + shift, 12))
}

export function calendarGrid(month: string, anchor: string, expanded: boolean) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1, 12)
  const leading = (first.getDay() + 6) % 7
  const length = new Date(y, m, 0).getDate()
  const day = anchor.startsWith(month) ? Number(anchor.slice(-2)) : length
  const start = expanded ? 0 : Math.floor((leading + day - 1) / 7) * 7
  const count = expanded ? Math.ceil((leading + length) / 7) * 7 : 7
  return Array.from({ length: count }, (_, i) => localDate(new Date(y, m - 1, 1 - leading + start + i, 12)))
}

export function dayAmount(fen: number) {
  if (!fen) return '–'
  if (fen < 100000) return String(Number((fen / 100).toFixed(2)))
  if (fen < 1000000) return String(Math.floor(fen / 100))
  const unit = fen >= 1e10 ? 1e10 : 1e6
  return String(Math.floor(fen / unit * 10) / 10) + (unit === 1e10 ? '亿' : '万')
}
