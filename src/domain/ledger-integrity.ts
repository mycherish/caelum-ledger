import { isValidLocalDate, isValidLocalTime, localDate } from './date'
import { isValidAmountFen } from './money'
import { normalizeProjectName, PROJECT_MAX_LENGTH } from './project'
import { groupRefunds, inspectRefunds, type RefundIssue } from './refund'
import { hasInvalidDefaultOrigin } from './category'
import type { AppSettings, Category, Refund, Transaction } from './types'

export type LedgerIntegrityIssueCode =
  | 'missing-category'
  | 'category-type-mismatch'
  | RefundIssue['code']
  | 'invalid-record'
  | 'non-json-value'

export interface LedgerIntegrityIssue {
  code: LedgerIntegrityIssueCode
  message: string
  categoryId?: string
  transactionId?: string
  refundId?: string
  refundIds?: string[]
  settingKey?: string
  field?: string
}

export interface LedgerIntegrityInput {
  transactions: readonly Transaction[]
  refunds: readonly Refund[]
  categories: readonly Category[]
  settings?: readonly AppSettings[]
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function timestamp(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}

function direction(value: string) {
  return value === 'expense' || value === 'income'
}

type ReportField = (field: string, reason: string) => void

function inspectEntry(row: Transaction | Refund, report: ReportField) {
  if (!text(row.id)) report('id', '缺少有效 ID')
  if (typeof row.note !== 'string') report('note', '备注无效')
  if (!timestamp(row.createdAt)) report('createdAt', '创建时间无效')
  if (!timestamp(row.updatedAt)) report('updatedAt', '更新时间无效')
}

function inspectTransaction(row: Transaction, report: ReportField, validDates: Set<string>) {
  inspectEntry(row, report)
  if (!direction(row.type)) report('type', '收支类型无效')
  if (!isValidAmountFen(row.amount)) report('amount', '金额必须是大于 0 的整数分')
  if (!text(row.categoryId)) report('categoryId', '缺少分类 ID')
  if (!validDates.has(row.date)) {
    if (!text(row.date) || !isValidLocalDate(row.date)) report('date', '日期无效')
    else validDates.add(row.date)
  }
  if (row.time !== undefined && (!text(row.time) || !isValidLocalTime(row.time))) report('time', '时间无效')
  if (row.project !== undefined) {
    const project = text(row.project) ? normalizeProjectName(row.project) : ''
    if (!project || project.length > PROJECT_MAX_LENGTH) report('project', '项目无效')
  }
  if (row.importKey !== undefined && !text(row.importKey)) report('importKey', '导入标识无效')
}

function inspectCategory(row: Category, report: ReportField) {
  if (!text(row.id)) report('id', '缺少有效 ID')
  if (!text(row.name)) report('name', '名称无效')
  if (!direction(row.type)) report('type', '收支类型无效')
  if (!text(row.icon)) report('icon', '缺少图标')
  if (!timestamp(row.sortOrder)) report('sortOrder', '排序值无效')
  if (typeof row.isActive !== 'boolean') report('isActive', '启用状态无效')
  if (hasInvalidDefaultOrigin(row)) report('defaultOrigin', '来源标记无效')
}

// 每条记录只检查一次。按实际字段和关联生成问题，不按中文提示文案合并不同记录。
export function inspectLedgerIntegrity(input: LedgerIntegrityInput) {
  const issues: LedgerIntegrityIssue[] = []
  const categoryById = new Map<string, Category>()
  const transactionById = new Map<string, Transaction>()
  const refundIds = new Set<string>()
  const settingKeys = new Set<string>()
  const validDates = new Set<string>()

  for (const [index, row] of input.categories.entries()) {
    const report: ReportField = (field, reason) =>
      issues.push({
        code: 'invalid-record',
        field,
        categoryId: row.id,
        message: `第 ${index + 1} 个分类${reason}`,
      })
    inspectCategory(row, report)
    if (categoryById.has(row.id)) report('id', '存在重复的分类 ID')
    categoryById.set(row.id, row)
  }
  for (const [index, row] of input.transactions.entries()) {
    const report: ReportField = (field, reason) =>
      issues.push({
        code: 'invalid-record',
        field,
        transactionId: row.id,
        categoryId: row.categoryId,
        message: `第 ${index + 1} 条账单${reason}`,
      })
    inspectTransaction(row, report, validDates)
    if (transactionById.has(row.id)) report('id', '存在重复的账单 ID')
    transactionById.set(row.id, row)
    if (!text(row.categoryId)) continue
    const category = categoryById.get(row.categoryId)
    if (!category) {
      issues.push({
        code: 'missing-category',
        message: `第 ${index + 1} 条账单引用了不存在的分类 ${row.categoryId}`,
        categoryId: row.categoryId,
        transactionId: row.id,
      })
    } else if (direction(row.type) && direction(category.type) && category.type !== row.type) {
      issues.push({
        code: 'category-type-mismatch',
        message: `第 ${index + 1} 条账单的分类与收支类型不一致`,
        categoryId: row.categoryId,
        transactionId: row.id,
      })
    }
  }
  for (const [index, row] of input.refunds.entries()) {
    const report: ReportField = (field, reason) =>
      issues.push({
        code: 'invalid-refund',
        field,
        refundId: row.id,
        transactionId: row.transactionId,
        categoryId: transactionById.get(row.transactionId)?.categoryId,
        message: `第 ${index + 1} 条退款${reason}`,
      })
    inspectEntry(row, report)
    if (refundIds.has(row.id)) report('id', '存在重复的退款 ID')
    refundIds.add(row.id)
  }
  const today = localDate()
  for (const [transactionId, refunds] of groupRefunds(input.refunds)) {
    for (const issue of inspectRefunds(transactionById.get(transactionId), refunds, today)) issues.push(issue)
  }

  for (const [index, row] of (input.settings ?? []).entries()) {
    const report: ReportField = (field, reason) =>
      issues.push({
        code: 'invalid-record',
        field,
        settingKey: row.key,
        message: `第 ${index + 1} 项设置${reason}`,
      })
    if (!text(row.key)) report('key', '缺少有效 key')
    if (settingKeys.has(row.key)) report('key', '存在重复的设置项')
    settingKeys.add(row.key)
    if (!Object.hasOwn(row, 'value')) report('value', '缺少 value')
    if (!timestamp(row.updatedAt)) report('updatedAt', '更新时间无效')
  }

  // 损坏的关联字段可能不是字符串。原始值由诊断四表保留，错误元数据只引用有效 ID。
  for (const issue of issues) {
    for (const key of ['transactionId', 'categoryId', 'refundId', 'settingKey'] as const) {
      if (!text(issue[key])) delete issue[key]
    }
    if (issue.refundIds) issue.refundIds = issue.refundIds.filter(text)
  }
  return { issues, blocking: issues }
}
