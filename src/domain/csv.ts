/** RFC 4180 风格的 CSV 解析：支持 BOM、CRLF/LF、引号内分隔符与换行、双引号转义。 */
export type CsvDelimiter = ',' | ';' | '\t'

export interface CsvDocument {
  headers: string[]
  rows: string[][]
  delimiter: CsvDelimiter
}

function detectDelimiter(text: string): CsvDelimiter {
  let inQuotes = false
  const counts: Record<CsvDelimiter, number> = { ',': 0, ';': 0, '\t': 0 }
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      if (inQuotes && text[index + 1] === '"') { index += 1; continue }
      inQuotes = !inQuotes
      continue
    }
    if (inQuotes) continue
    if (char === '\n' || char === '\r') break
    if (char === ',' || char === ';' || char === '\t') counts[char] += 1
  }
  if (counts['\t'] > 0 && counts['\t'] >= counts[','] && counts['\t'] >= counts[';']) return '\t'
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';'
  return ','
}

export function parseCsvMatrix(text: string, delimiter?: CsvDelimiter): { records: string[][]; delimiter: CsvDelimiter } {
  const source = text.replace(/^\uFEFF/, '')
  if (!source.trim()) throw new Error('CSV 文件为空')
  const separator = delimiter ?? detectDelimiter(source)
  const records: string[][] = []
  let record: string[] = []
  let field = ''
  let inQuotes = false
  let justClosedQuote = false
  let line = 1
  let index = 0

  const finishRecord = () => {
    record.push(field)
    field = ''
    justClosedQuote = false
    if (!(record.length === 1 && record[0].trim() === '')) records.push(record)
    record = []
  }

  while (index < source.length) {
    const char = source[index]
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') { field += '"'; index += 2; continue }
        inQuotes = false
        justClosedQuote = true
        index += 1
        continue
      }
      if (char === '\n') line += 1
      field += char
      index += 1
      continue
    }
    if (char === '"') {
      if (field.length > 0 || justClosedQuote) throw new Error(`CSV 第 ${line} 行的引号位置无效`)
      inQuotes = true
      index += 1
      continue
    }
    if (char === separator) {
      record.push(field)
      field = ''
      justClosedQuote = false
      index += 1
      continue
    }
    if (char === '\r' || char === '\n') {
      if (justClosedQuote) {
        finishRecord()
      } else {
        finishRecord()
      }
      if (char === '\r' && source[index + 1] === '\n') index += 2
      else index += 1
      line += 1
      continue
    }
    if (justClosedQuote) throw new Error(`CSV 第 ${line} 行的引号后存在多余字符`)
    field += char
    index += 1
  }

  if (inQuotes) throw new Error(`CSV 引号未闭合（从第 ${line} 行附近开始）`)
  if (field.length > 0 || record.length > 0 || justClosedQuote) finishRecord()
  if (!records.length) throw new Error('CSV 文件为空')
  return { records, delimiter: separator }
}

export function parseCsvDocument(text: string, delimiter?: CsvDelimiter): CsvDocument {
  const parsed = parseCsvMatrix(text, delimiter)
  const headers = parsed.records[0].map(header => header.trim())
  if (!headers.some(header => header.length > 0)) throw new Error('CSV 表头为空')
  return { headers, rows: parsed.records.slice(1), delimiter: parsed.delimiter }
}
