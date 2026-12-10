export function parseYuan(input: string): number | null {
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(input)) return null
  const [yuan, fraction = ''] = input.split('.')
  return Number(yuan) * 100 + Number((fraction + '00').slice(0, 2))
}
export function formatFen(fen: number): string {
  return (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
