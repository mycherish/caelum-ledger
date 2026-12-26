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
 * 原生金额输入（type=text + inputmode=decimal）的纯函数归一化。
 * 兼容手机数字键盘可能送出的全角数字与本地小数分隔符；最终输出始终是
 * 最多 9 位整数、最多 2 位小数的点号小数串，再交给 parseYuan 转整数分。
 * 只清理输入，不改变金额计算规则；不合法输入返回空串。
 */
export function normalizeAmountInput(raw: string): string {
  const cleaned = raw
    .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/[，。．、]/g, ',')
    .replace(/\s+/g, '')
    .replace(/[^\d.,]/g, '')
  const lastSeparator = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','))
  const hasDecimal = lastSeparator >= 0
  const integerSource = hasDecimal ? cleaned.slice(0, lastSeparator) : cleaned
  const fractionSource = hasDecimal ? cleaned.slice(lastSeparator + 1) : ''
  const digits = integerSource.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  const integer = digits.slice(0, 9)
  if (!hasDecimal) return integer
  const fraction = fractionSource.replace(/\D/g, '').slice(0, 2)
  return `${integer || '0'}.${fraction}`
}

export function formatFenInput(fen: number): string {
  const yuan = Math.floor(fen / 100)
  const cents = fen % 100
  return cents === 0 ? String(yuan) : `${yuan}.${String(cents).padStart(2, '0')}`
}

export function formatFen(fen: number): string {
  return (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
