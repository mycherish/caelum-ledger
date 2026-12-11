const AMOUNT_PATTERN = /^\d{1,9}(\.\d{0,2})?$/

export function parseYuan(input: string): number | null {
  if (!AMOUNT_PATTERN.test(input)) return null
  const [yuan, fraction = ''] = input.split('.')
  return Number(yuan) * 100 + Number((fraction + '00').slice(0, 2))
}

export function isValidAmountFen(fen: number | null): fen is number {
  return fen !== null && Number.isSafeInteger(fen) && fen > 0
}

/**
 * 自定义数字键盘的纯函数输入处理，避免把金额编辑规则散落在组件里。
 * key 支持 '0'-'9'、'.'、'del'（退格）、'clear'（清空）。
 */
export function applyAmountKey(current: string, key: string): string {
  if (key === 'del') return current.slice(0, -1)
  if (key === 'clear') return ''
  if (key === '.') return current.includes('.') ? current : current === '' ? '0.' : `${current}.`
  if (!/^\d$/.test(key)) return current
  if (current.includes('.')) {
    const fraction = current.split('.')[1] ?? ''
    return fraction.length >= 2 ? current : current + key
  }
  if (current === '0') return key === '0' ? current : key
  if (current.length >= 9) return current
  return current + key
}

export function formatFenInput(fen: number): string {
  const yuan = Math.floor(fen / 100)
  const cents = fen % 100
  return cents === 0 ? String(yuan) : `${yuan}.${String(cents).padStart(2, '0')}`
}

export function formatFen(fen: number): string {
  return (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
