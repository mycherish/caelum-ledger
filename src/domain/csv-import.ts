import type { Category, Transaction, TransactionType } from './types'
import type { CsvDocument } from './csv'
import { isValidLocalDate, isValidLocalTime } from './date'
import { normalizeProjectName, projectMatchKey, PROJECT_MAX_LENGTH } from './project'
import { detectCsvLoanPrincipalMovement, loanPrincipalLabel } from './loan-movement'

/** 可映射的导入目标字段（未出现的列可按需忽略）。 */
export const CSV_IMPORT_FIELDS = ['datetime', 'date', 'time', 'amount', 'type', 'category', 'project', 'note'] as const
export type CsvImportField = typeof CSV_IMPORT_FIELDS[number]
export type CsvFieldMapping = Record<CsvImportField, number | null>

export const CSV_FIELD_LABELS: Record<CsvImportField, string> = {
  datetime: '日期时间', date: '日期', time: '时间', amount: '金额', type: '收支类型', category: '分类', project: '项目', note: '备注',
}

/** 用户已确认的迁移规则：仅在预览中作为默认建议，用户仍可在写入前改映射。 */
export const CONFIRMED_CATEGORY_ALIASES: Readonly<Record<string, string>> = {
  // “投资”只是本次历史 CSV 的类别映射，仍记为 expense/其他；
  // 原备注、项目和 importKey 都保留，未来投资模块可按这些信息迁移。
  Coffee: '餐饮', '网络通讯': '通讯', '数码配件': '数码产品', '投资': '其他', '日用': '日用百货', '人情': '人情往来',
}
export const CONFIRMED_PROJECT_ALIASES: Readonly<Record<string, string>> = {
  americano: 'Coffee', latte: 'Coffee', '茶百道': 'Coffee', 'americano 茶百道美团券': 'Coffee',
}

const FIELD_ALIASES: Record<CsvImportField, string[]> = {
  datetime: ['创建时间', '交易时间', '记账时间', '日期时间', 'datetime', 'createdat', 'createdtime', 'dateandtime'],
  date: ['日期', '记账日期', '交易日期', 'date', 'day'],
  time: ['时间', '时刻', 'time'],
  amount: ['金额', '金额元', '交易金额', 'amount', 'price'],
  type: ['类型', '收支类型', '收支', '交易类型', 'type', 'transactiontype'],
  category: ['分类', '类别', '分类名称', 'category'],
  project: ['项目', '项目名称', 'project'],
  note: ['备注', '说明', 'note', 'memo', 'remark', 'remarks', 'description'],
}

function headerKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[（(][^）)]*[）)]/g, '').replace(/[\s_-]+/g, '')
}

export function emptyFieldMapping(): CsvFieldMapping {
  return { datetime: null, date: null, time: null, amount: null, type: null, category: null, project: null, note: null }
}

/** 按表头别名自动识别，列与字段一对一；识别结果始终可在界面调整。 */
export function detectFieldMapping(headers: readonly string[]): CsvFieldMapping {
  const mapping = emptyFieldMapping()
  const used = new Set<number>()
  for (const field of CSV_IMPORT_FIELDS) {
    const aliases = FIELD_ALIASES[field].map(headerKey)
    const index = headers.findIndex((header, candidate) => !used.has(candidate) && aliases.includes(headerKey(header)))
    if (index >= 0) { mapping[field] = index; used.add(index) }
  }
  return mapping
}

export function validateFieldMapping(mapping: CsvFieldMapping, headers: readonly string[]): string[] {
  const errors: string[] = []
  const used = new Map<number, CsvImportField>()
  for (const field of CSV_IMPORT_FIELDS) {
    const index = mapping[field]
    if (index === null || index === undefined) continue
    if (!Number.isInteger(index) || index < 0 || index >= headers.length) { errors.push(`${CSV_FIELD_LABELS[field]}映射的列不存在`); continue }
    const previous = used.get(index)
    if (previous) errors.push(`“${headers[index]}”列被同时映射为${CSV_FIELD_LABELS[previous]}和${CSV_FIELD_LABELS[field]}`)
    else used.set(index, field)
  }
  if (mapping.amount === null) errors.push('请选择金额列')
  if (mapping.category === null) errors.push('请选择分类列')
  if (mapping.datetime !== null && mapping.date !== null) errors.push('日期时间与日期只能二选一')
  if (mapping.datetime !== null && mapping.time !== null) errors.push('已选择日期时间列，无需再选择时间列')
  if (mapping.datetime === null && mapping.date === null) errors.push('请选择日期时间列或日期列')
  if (mapping.datetime === null && mapping.date === null && mapping.time !== null) errors.push('单独的时间列需要搭配日期列')
  return errors
}

function assertFieldMapping(mapping: CsvFieldMapping, headers: readonly string[]): void {
  const errors = validateFieldMapping(mapping, headers)
  if (errors.length) throw new Error(errors.join('；'))
}

function textOf(value: string): string { return value.normalize('NFKC').trim() }
function pad2(value: number): string { return String(value).padStart(2, '0') }

export function parseImportDate(input: string): string {
  const value = textOf(input)
  const match = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(value)
  if (!match) throw new Error(`日期格式无法识别：“${value || '空'}”`)
  const date = `${match[1]}-${pad2(Number(match[2]))}-${pad2(Number(match[3]))}`
  if (!isValidLocalDate(date)) throw new Error(`日期无效：“${value}”`)
  return date
}

export function parseImportTime(input: string): string | undefined {
  const value = textOf(input)
  if (!value) return undefined
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value)
  if (!match) throw new Error(`时间格式无法识别：“${value}”`)
  if (match[3] !== undefined && match[3] !== '00') throw new Error(`时间仅支持到分钟：“${value}”`)
  const time = `${pad2(Number(match[1]))}:${match[2]}`
  if (!isValidLocalTime(time)) throw new Error(`时间无效：“${value}”`)
  return time
}

export function parseImportDateTime(input: string): { date: string; time?: string } {
  const value = textOf(input).replace(/\s+/g, ' ')
  if (!value) throw new Error('日期时间为空')
  const match = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/.exec(value)
  if (!match) throw new Error(`日期时间格式无法识别：“${value}”`)
  const date = parseImportDate(match[1] + '-' + match[2] + '-' + match[3])
  if (!match[4]) return { date }
  const time = parseImportTime(match[4])
  return time ? { date, time } : { date }
}

/** 元字符串 → 整数分，全程整数运算；负号只报错，绝不据此推断支出。 */
export function parseImportAmount(input: string): number {
  let value = textOf(input)
  if (!value) throw new Error('金额为空')
  if (/^[-−]/.test(value)) throw new Error('金额不能为负数（不会自动把负数解释为支出）')
  value = value.replace(/^[¥￥]\s*/, '')
  if (value.startsWith('+')) value = value.slice(1)
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)) throw new Error(`金额格式不正确（最多两位小数）：“${input}”`)
  const clean = value.replace(/,/g, '')
  const [integerPart, fractionPart = ''] = clean.split('.')
  const fen = Number(integerPart) * 100 + Number(fractionPart.padEnd(2, '0'))
  if (!Number.isSafeInteger(fen) || fen <= 0) throw new Error('金额必须是大于 0 的有限整数分')
  return fen
}

function parseType(input: string, fallback: TransactionType): TransactionType {
  const value = textOf(input).toLowerCase()
  if (!value) return fallback
  if (['expense', '支出', '支', '消费', 'out'].includes(value)) return 'expense'
  if (['income', '收入', '收', '入账', 'in'].includes(value)) return 'income'
  throw new Error(`收支类型无法识别：“${textOf(input)}”`)
}

export type CsvImportTransaction = Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'date' | 'time' | 'project' | 'note' | 'importKey'>

/** 导入后的完整字段签名：不包含随机 ID 与时间戳，用于按内容配平重复次数。 */
export function transactionSignature(tx: Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'date' | 'time' | 'project' | 'note'>): string {
  return JSON.stringify([tx.type, tx.amount, tx.categoryId, tx.date, tx.time ?? '', normalizeProjectName(tx.project ?? ''), tx.note.trim()])
}

export function importHash64(value: string): string {
  let hash = 0xcbf29ce484222325n
  const bytes = new TextEncoder().encode(value)
  for (const byte of bytes) {
    hash ^= BigInt(byte)
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

export type DuplicateReason = 'importKey' | 'signature'
export interface CsvImportRowPreview {
  rowIndex: number
  line: number
  errors: string[]
  valid: boolean
  raw: { type: string; amount: string; date: string; time: string; category: string; project: string; note: string }
  transaction?: CsvImportTransaction
  /** 本条与原项目已有一笔内容重复；默认跳过，可通过 duplicateOverrides 逐条要求仍导入。 */
  duplicate: boolean
  duplicateReason?: DuplicateReason
  projectRewritten: boolean
  willImport: boolean
}

export interface CsvCategorySummary { id: string; name: string; type: TransactionType; count: number; amountFen: number }
export interface CsvProjectSummary { project: string; count: number; amountFen: number }
export interface CsvIgnoredColumn { index: number; header: string; nonEmptyCount: number }

export interface CsvImportPreview {
  rows: CsvImportRowPreview[]
  totalRows: number
  validCount: number
  errorCount: number
  newCount: number
  duplicateCount: number
  importCount: number
  skipCount: number
  validAmountFen: number
  importAmountFen: number
  newAmountFen: number
  categorySummary: CsvCategorySummary[]
  projectSummary: CsvProjectSummary[]
  typeSummary: Array<{ type: TransactionType; count: number; amountFen: number }>
  dateRange: { from: string; to: string } | null
  withoutProjectCount: number
  noteAppendedCount: number
  ignoredColumns: CsvIgnoredColumn[]
  warnings: string[]
}

export interface CsvImportPreviewInput {
  document: CsvDocument
  mapping: CsvFieldMapping
  defaultType: TransactionType
  categoryMapping: Readonly<Record<string, string>>
  projectMapping: Readonly<Record<string, string>>
  existingTransactions: readonly Transaction[]
  categories: readonly Category[]
  duplicateOverrides?: readonly number[]
}

export interface CsvImportRequest {
  document: CsvDocument
  mapping: CsvFieldMapping
  defaultType: TransactionType
  categoryMapping: Record<string, string>
  projectMapping: Record<string, string>
  duplicateOverrides?: number[]
}

function rowValue(row: readonly string[], mapping: CsvFieldMapping, field: CsvImportField): string {
  const index = mapping[field]
  return index === null ? '' : row[index] ?? ''
}

export function buildCsvImportPreview(input: CsvImportPreviewInput): CsvImportPreview {
  const { document, mapping } = input
  assertFieldMapping(mapping, document.headers)
  if (!document.rows.length) throw new Error('CSV 没有数据行')
  const categoryById = new Map(input.categories.map(category => [category.id, category]))
  const idColumn = document.headers.findIndex(header => headerKey(header) === '流水id')
  const byId = new Map(input.existingTransactions.map(tx => [tx.id, tx]))
  const byKey = new Map(input.existingTransactions.filter(tx => tx.importKey).map(tx => [tx.importKey, tx]))
  const existingSignatureCounts = new Map<string, number>()
  for (const tx of input.existingTransactions) {
    const signature = transactionSignature(tx)
    existingSignatureCounts.set(signature, (existingSignatureCounts.get(signature) ?? 0) + 1)
  }

  const rawKeyOccurrences = new Map<string, number>()
  const detectedType = detectFieldMapping(document.headers).type
  const originalIdColumn = document.headers.findIndex(header => headerKey(header) === '原账单id')
  const rows: CsvImportRowPreview[] = document.rows.map((row, rowIndex) => {
    const rawKey = JSON.stringify([document.headers, row])
    const occurrence = rawKeyOccurrences.get(rawKey) ?? 0
    rawKeyOccurrences.set(rawKey, occurrence + 1)
    const importKey = `csv:${importHash64(rawKey + '\u001d' + String(occurrence))}`
    const raw = {
      type: rowValue(row, mapping, 'type'), amount: rowValue(row, mapping, 'amount'),
      date: rowValue(row, mapping, mapping.datetime === null ? 'date' : 'datetime'),
      time: rowValue(row, mapping, 'time'), category: rowValue(row, mapping, 'category'),
      project: rowValue(row, mapping, 'project'), note: rowValue(row, mapping, 'note'),
    }
    const errors: string[] = []
    if (row.length !== document.headers.length) errors.push(`列数不符：应为 ${document.headers.length} 列，实际 ${row.length} 列`)

    let type: TransactionType | undefined
    // 即使手动忽略了类型列，也不能把导出的退款按默认收支类型写入。
    const typeValues = [raw.type, detectedType === null ? '' : row[detectedType] ?? '']
    if (row[originalIdColumn]?.trim() || typeValues.some(value => /^(退款|refund)$/i.test(textOf(value)))) {
      errors.push('CSV 暂不支持导入退款，请用 JSON 恢复完整账本，或移除退款行后在原支出中记录退款')
    } else {
      const loanMovement = detectCsvLoanPrincipalMovement([...typeValues, raw.category, raw.project, raw.note])
      if (loanMovement) {
        errors.push(`检测到${loanPrincipalLabel(loanMovement)}，CSV 不会把本金导入普通收支，请在借贷管理中记录`)
        try { type = parseType(raw.type, input.defaultType) } catch { type = input.defaultType }
      } else {
        try { type = parseType(raw.type, input.defaultType) } catch (error) { errors.push(error instanceof Error ? error.message : '收支类型无效') }
      }
    }

    let amount = 0
    try { amount = parseImportAmount(raw.amount) } catch (error) { errors.push(error instanceof Error ? error.message : '金额无效') }

    let date = ''
    let time: string | undefined
    try {
      if (mapping.datetime !== null) {
        const parsed = parseImportDateTime(raw.date)
        date = parsed.date; time = parsed.time
      } else {
        date = parseImportDate(raw.date)
        if (mapping.time !== null) time = parseImportTime(raw.time)
      }
    } catch (error) { errors.push(error instanceof Error ? error.message : '日期无效') }

    let categoryId = ''
    try {
      const sourceCategory = raw.category.trim()
      if (!sourceCategory) throw new Error('分类为空')
      const targetId = type && input.categoryMapping[categoryKey(type, sourceCategory)]
      if (targetId === undefined) throw new Error(`分类未映射：“${sourceCategory}”`)
      const category = categoryById.get(targetId)
      if (!category) throw new Error(`分类映射目标不存在：“${sourceCategory}”`)
      if (type && category.type !== type) throw new Error(`分类“${category.name}”与收支类型不一致`)
      if (!category.isActive) throw new Error(`分类“${category.name}”已停用`)
      categoryId = targetId
    } catch (error) { errors.push(error instanceof Error ? error.message : '分类无效') }

    let project: string | undefined
    let projectRewritten = false
    let note = raw.note.trim()
    try {
      const sourceProject = raw.project.trim()
      if (sourceProject) {
        const key = projectMatchKey(sourceProject)
        if (!Object.prototype.hasOwnProperty.call(input.projectMapping, key)) throw new Error(`项目未映射：“${sourceProject}”`)
        const target = normalizeProjectName(input.projectMapping[key] ?? '')
        if (target.length > PROJECT_MAX_LENGTH) throw new Error(`项目名称不能超过 ${PROJECT_MAX_LENGTH} 个字符`)
        projectRewritten = !target || projectMatchKey(target) !== key
        project = target || undefined
        if (projectRewritten) note = note ? `${note} · 原项目：${sourceProject}` : `原项目：${sourceProject}`
      }
    } catch (error) { errors.push(error instanceof Error ? error.message : '项目无效') }

    const valid = errors.length === 0 && type !== undefined && date.length > 0 && categoryId.length > 0
    const transaction: CsvImportTransaction | undefined = valid && type
      ? { type, amount, categoryId, date, ...(time ? { time } : {}), ...(project ? { project } : {}), note, importKey }
      : undefined
    return { rowIndex, line: rowIndex + 2, errors, valid, raw, transaction, duplicate: false, projectRewritten, willImport: false }
  })

  // 优先占用原流水对应的签名次数，改映射后不能扣减新分类下其他交易的次数。
  const matchedIds = new Set<string>()
  for (const row of rows) {
    if (!row.transaction) continue
    const id = document.rows[row.rowIndex][idColumn]?.trim()
    const existing = (id && byId.get(id)) || byKey.get(row.transaction.importKey)
    if (!existing) continue
    row.duplicate = true
    row.duplicateReason = 'importKey'
    if (matchedIds.has(existing.id)) continue
    matchedIds.add(existing.id)
    const signature = transactionSignature(existing)
    existingSignatureCounts.set(signature, (existingSignatureCounts.get(signature) ?? 0) - 1)
  }
  for (const row of rows) {
    if (!row.transaction || row.duplicate) continue
    const signature = transactionSignature(row.transaction)
    const remaining = existingSignatureCounts.get(signature) ?? 0
    if (remaining > 0) {
      row.duplicate = true
      row.duplicateReason = 'signature'
      existingSignatureCounts.set(signature, remaining - 1)
    }
  }

  const overrides = new Set(input.duplicateOverrides ?? [])
  for (const row of rows) row.willImport = Boolean(row.transaction) && (!row.duplicate || overrides.has(row.rowIndex))

  const validRows = rows.filter((row): row is CsvImportRowPreview & { transaction: CsvImportTransaction } => row.valid && Boolean(row.transaction))
  const duplicateCount = validRows.filter(row => row.duplicate).length
  const importRows = validRows.filter(row => row.willImport)
  const categoryMap = new Map<string, CsvCategorySummary>()
  const projectMap = new Map<string, CsvProjectSummary>()
  const typeMap = new Map<TransactionType, { type: TransactionType; count: number; amountFen: number }>()
  let validAmountFen = 0
  let importAmountFen = 0
  let newAmountFen = 0
  let from = ''
  let to = ''
  for (const row of validRows) {
    const tx = row.transaction
    validAmountFen += tx.amount
    if (row.willImport) importAmountFen += tx.amount
    if (!row.duplicate) newAmountFen += tx.amount
    if (!from || tx.date < from) from = tx.date
    if (!to || tx.date > to) to = tx.date
    const category = categoryById.get(tx.categoryId)
    const cs = categoryMap.get(tx.categoryId)
    if (cs) { cs.count += 1; cs.amountFen += tx.amount }
    else categoryMap.set(tx.categoryId, { id: tx.categoryId, name: category?.name ?? '未知分类', type: tx.type, count: 1, amountFen: tx.amount })
    const projectName = tx.project?.trim() ?? ''
    if (projectName) {
      const ps = projectMap.get(projectName)
      if (ps) { ps.count += 1; ps.amountFen += tx.amount }
      else projectMap.set(projectName, { project: projectName, count: 1, amountFen: tx.amount })
    }
    const ts = typeMap.get(tx.type)
    if (ts) { ts.count += 1; ts.amountFen += tx.amount }
    else typeMap.set(tx.type, { type: tx.type, count: 1, amountFen: tx.amount })
  }

  const usedColumns = new Set(CSV_IMPORT_FIELDS.map(field => mapping[field]).filter((index): index is number => index !== null && index !== undefined))
  if (idColumn >= 0) usedColumns.add(idColumn)
  const ignoredColumns: CsvIgnoredColumn[] = document.headers
    .map((header, index) => ({ index, header, nonEmptyCount: document.rows.filter(row => (row[index] ?? '').trim().length > 0).length }))
    .filter(column => !usedColumns.has(column.index))

  const warnings: string[] = []
  for (const column of ignoredColumns) {
    if (column.nonEmptyCount > 0) warnings.push(`未映射列“${column.header}”有 ${column.nonEmptyCount} 个非空值，导入时会忽略`)
  }
  const errorCount = rows.length - validRows.length
  const importCount = importRows.length

  return {
    rows, totalRows: rows.length, validCount: validRows.length, errorCount,
    newCount: validRows.length - duplicateCount, duplicateCount, importCount, skipCount: validRows.length - importCount,
    validAmountFen, importAmountFen, newAmountFen,
    categorySummary: [...categoryMap.values()].sort((a, b) => b.amountFen - a.amountFen || a.name.localeCompare(b.name, 'zh-CN')),
    projectSummary: [...projectMap.values()].sort((a, b) => b.amountFen - a.amountFen || a.project.localeCompare(b.project, 'zh-CN')),
    typeSummary: [...typeMap.values()].sort((a, b) => a.type.localeCompare(b.type)),
    dateRange: from ? { from, to } : null,
    withoutProjectCount: validRows.filter(row => !row.transaction.project).length,
    noteAppendedCount: validRows.filter(row => row.projectRewritten).length,
    ignoredColumns, warnings,
  }
}

function activeCategoriesFor(categories: readonly Category[], type: TransactionType): Category[] {
  return categories.filter(category => category.isActive && category.type === type)
}

function categoryKey(type: TransactionType, name: string): string {
  return type + ':' + name
}

export function categorySourcesFor(document: CsvDocument, mapping: CsvFieldMapping, defaultType: TransactionType) {
  const sources = new Map<string, { key: string; name: string; type: TransactionType }>()
  for (const row of document.rows) {
    const name = rowValue(row, mapping, 'category').trim()
    if (!name) continue
    try {
      const type = parseType(rowValue(row, mapping, 'type'), defaultType)
      const key = categoryKey(type, name)
      sources.set(key, { key, name, type })
    } catch {
      // 无效方向由逐行预览报错，不生成错误的映射选项。
    }
  }
  return [...sources.values()]
}

export function suggestCategoryMapping(document: CsvDocument, mapping: CsvFieldMapping, categories: readonly Category[], defaultType: TransactionType): Record<string, string> {
  const result: Record<string, string> = {}
  for (const { key, name: source, type } of categorySourcesFor(document, mapping, defaultType)) {
    const candidates = activeCategoriesFor(categories, type)
    const exact = candidates.filter(category => category.name.trim() === source)
    const matches = exact.length ? exact : candidates.filter(category => category.name.trim() === CONFIRMED_CATEGORY_ALIASES[source])
    result[key] = matches.length === 1 ? matches[0].id : ''
  }
  return result
}

function preferredProjectDisplay(variants: string[]): string {
  const unique = [...new Set(variants.map(normalizeProjectName).filter(Boolean))]
  return unique.find(value => /^[A-Z][a-z]/.test(value)) ?? [...unique].sort((a, b) => a.localeCompare(b, 'zh-CN'))[0] ?? ''
}

export function suggestProjectMapping(document: CsvDocument, mapping: CsvFieldMapping, existingTransactions: readonly Transaction[]): Record<string, string> {
  if (mapping.project === null) return {}
  const existingByKey = new Map<string, string>()
  for (const tx of existingTransactions) {
    const name = normalizeProjectName(tx.project ?? '')
    if (name && !existingByKey.has(projectMatchKey(name))) existingByKey.set(projectMatchKey(name), name)
  }
  const groups = new Map<string, string[]>()
  for (const row of document.rows) {
    const name = normalizeProjectName(row[mapping.project] ?? '')
    if (!name) continue
    const key = projectMatchKey(name)
    const values = groups.get(key)
    if (values) values.push(name); else groups.set(key, [name])
  }
  const displayByKey = new Map<string, string>(existingByKey)
  for (const [key, variants] of groups) if (!displayByKey.has(key)) displayByKey.set(key, preferredProjectDisplay(variants))
  const result: Record<string, string> = {}
  for (const key of groups.keys()) {
    let target = displayByKey.get(key) ?? key
    const alias = CONFIRMED_PROJECT_ALIASES[key]
    if (!existingByKey.has(key) && alias) {
      const aliasKey = projectMatchKey(alias)
      // 确认规则里的 Coffee 可能只来自这四个源项目（CSV 中没有名为 Coffee 的项目）。
      target = displayByKey.get(aliasKey) ?? normalizeProjectName(alias)
    }
    result[key] = target
  }
  return result
}

export function sourceColumnDistinctValues(document: CsvDocument, mapping: CsvFieldMapping, field: CsvImportField): string[] {
  const index = mapping[field]
  if (index === null) return []
  return [...new Set(document.rows.map(row => (row[index] ?? '').trim()).filter(Boolean))]
}
