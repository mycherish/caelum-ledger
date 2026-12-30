import { completeCategories, db } from './db'
import { isV5Default, occupiesV5Name, prepareCategory, type CategoryDraft } from '../domain/category'
import { createId } from '../domain/id'
import { groupRefunds, refundSummary, validateRefunds } from '../domain/refund'
import { summarize } from '../domain/statistics'
import { refundRepository } from './refund'
import { isValidLocalDate, isValidLocalTime } from '../domain/date'
import { normalizeProjectName, PROJECT_MAX_LENGTH } from '../domain/project'
import type { Category, LedgerEntry, Transaction, TransactionType } from '../domain/types'
import { assertRecordUnchanged } from '../domain/record-equality'
import { publishLedgerSync } from '../services/ledger-sync'
import { linkLegacyLoanPrincipalTransactions } from '../domain/loan-movement'

function compareTransactionsNewestFirst(a: LedgerEntry, b: LedgerEntry): number {
  const byDate = b.date.localeCompare(a.date)
  if (byDate !== 0) return byDate
  const aHasTime = Boolean(a.time)
  const bHasTime = Boolean(b.time)
  if (aHasTime && bHasTime && a.time !== b.time) return b.time!.localeCompare(a.time!)
  if (aHasTime !== bHasTime) return aHasTime ? -1 : 1
  return b.createdAt - a.createdAt
}

function listTransactions(month?: string) {
  return month
    ? db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    : db.transactions.toArray()
}

/** 一个快照内分别查本月到账的退款和本月支出的全部退款，跨月时两者不同。 */
function entries(month?: string): Promise<LedgerEntry[]> {
  return readEntries(month, month, true)
}

/** 统计用日期索引读取选定区间，省掉记账列表专用的退款摘要和全量排序。 */
function readEntries(fromMonth?: string, toMonth?: string, forLedger = false): Promise<LedgerEntry[]> {
  return db.transaction('r', [db.transactions, db.refunds, db.loans, db.loanRepayments], async () => {
    const range = fromMonth && toMonth ? { start: `${fromMonth}-01`, end: `${toMonth}-31` } : undefined
    const [transactions, arrivals, loans, loanRepayments] = await Promise.all([
      range ? db.transactions.where('date').between(range.start, range.end, true, true).toArray() : db.transactions.toArray(),
      range ? db.refunds.where('date').between(range.start, range.end, true, true).toArray() : db.refunds.toArray(),
      db.loans.toArray(),
      db.loanRepayments.toArray(),
    ])
    const originals = new Map(transactions.map((item) => [item.id, item]))
    const history = forLedger && range
      ? await db.refunds
          .where('transactionId')
          .anyOf([...originals.keys()])
          .toArray()
      : arrivals
    const groups = forLedger ? groupRefunds(history) : undefined
    const missingIds = [...new Set(arrivals.map((item) => item.transactionId).filter((id) => !originals.has(id)))]
    if (missingIds.length) {
      for (const item of await db.transactions.bulkGet(missingIds)) {
        if (item) originals.set(item.id, item)
      }
    }
    // 范围外原单参与本金识别时，必须纳入同日候选，避免误把不唯一的旧账单当作本金。
    if (!forLedger && range && loans.length && missingIds.length) {
      const extraDates = [...new Set(missingIds.flatMap(id => {
        const original = originals.get(id)
        return original ? [original.date] : []
      }))]
      if (extraDates.length) {
        for (const item of await db.transactions.where('date').anyOf(extraDates).toArray()) {
          originals.set(item.id, item)
        }
      }
    }
    const loanPrincipalLinks = loans.length
      ? linkLegacyLoanPrincipalTransactions([...originals.values()], loans, loanRepayments)
      : new Map()

    const result: LedgerEntry[] = transactions.map((item) => {
      const refunds = groups?.get(item.id)
      const loanPrincipal = loanPrincipalLinks.get(item.id)
      if (item.type === 'expense' && refunds) return { ...item, ...(loanPrincipal ? { loanPrincipal } : {}), refundSummary: refundSummary(item, refunds) }
      // 历史文件可能有同名扩展。只从展示对象排除，备份仍保留原值。
      if (!('refundSummary' in item)) return loanPrincipal ? { ...item, loanPrincipal } : item
      const { refundSummary: _legacy, ...entry } = item
      return loanPrincipal ? { ...entry, loanPrincipal } : entry
    })
    for (const refund of arrivals) {
      const original = originals.get(refund.transactionId)
      if (!original || original.type !== 'expense') throw new Error('退款关联的支出不存在')
      result.push({
        ...refund,
        type: 'refund',
        project: original.project,
        categoryId: original.categoryId,
        originalNote: original.note,
        ...(loanPrincipalLinks.get(original.id) ? { loanPrincipal: loanPrincipalLinks.get(original.id) } : {}),
      })
    }
    return forLedger ? result.sort(compareTransactionsNewestFirst) : result
  })
}

export const ledgerRepository = {
  entries,
  statisticsEntries: (fromMonth?: string, toMonth = fromMonth) => readEntries(fromMonth, toMonth),
  entryCount: () =>
    db.transaction(
      'r',
      db.transactions,
      db.refunds,
      async () => (await db.transactions.count()) + (await db.refunds.count()),
    ),
  get: (id: string) => db.transactions.get(id),
  count: () => db.transactions.count(),
  list: async (month?: string) => (await listTransactions(month)).sort(compareTransactionsNewestFirst),
  save: async (item: Transaction, expected?: Transaction) => {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) throw new Error('金额必须是大于 0 的整数分')
    if (item.type !== 'expense' && item.type !== 'income') throw new Error('收支类型无效')
    if (!item.categoryId) throw new Error('请选择分类')
    if (!isValidLocalDate(item.date)) throw new Error('日期格式无效')
    if (item.time !== undefined && item.time !== '' && !isValidLocalTime(item.time)) throw new Error('时间格式无效')
    const project = item.project ? normalizeProjectName(item.project) : ''
    if (project.length > PROJECT_MAX_LENGTH) throw new Error('项目名称过长')
    const result = await db.transaction('rw', db.transactions, db.refunds, db.categories, async () => {
      const current = await db.transactions.get(item.id)
      if (expected) assertRecordUnchanged(current, expected, '账单')
      validateRefunds(item, await refundRepository.forTransaction(item.id))
      const category = await db.categories.get(item.categoryId)
      if (!category || category.type !== item.type) throw new Error('请选择有效的收支分类')
      // 停用前已打开的表单不能再新增该分类的账单，历史原单仍可保留原分类。
      if (!category.isActive && current?.categoryId !== category.id) {
        throw new Error('分类已停用，请重新选择')
      }
      const fields: Transaction = {
        id: item.id,
        type: item.type,
        amount: item.amount,
        categoryId: item.categoryId,
        date: item.date,
        time: item.time || undefined,
        project: project || undefined,
        note: item.note.trim(),
        importKey: item.importKey || undefined,
        createdAt: current?.createdAt ?? item.createdAt,
        updatedAt: item.updatedAt,
      }
      // 只更新事务内读到的副本，保留未知扩展及其指向记录本身的引用。
      return db.transactions.put(current ? Object.assign(current, fields) : fields)
    })
    publishLedgerSync('mutation')
    return result
  },
  remove: async (id: string, expected?: Transaction) => {
    await db.transaction('rw', db.transactions, db.refunds, async () => {
      if (expected) assertRecordUnchanged(await db.transactions.get(id), expected, '账单')
      if (await db.refunds.where('transactionId').equals(id).count()) throw new Error('请先删除关联的退款记录')
      await db.transactions.delete(id)
    })
    publishLedgerSync('mutation')
  },
  categories: (type?: TransactionType) =>
    type
      ? db.categories
          .where('type')
          .equals(type)
          .filter((category) => category.isActive)
          .sortBy('sortOrder')
      : db.categories.toArray(),
  saveCategory: async (draft: CategoryDraft, original?: Category) => {
    const checkDefaults = original && original.name !== draft.name && occupiesV5Name(original)
    const tables = checkDefaults ? [db.categories, db.transactions, db.refunds] : [db.categories]
    const result = await db.transaction('rw', tables, async (tx) => {
      const rows = await db.categories.toArray()
      const current = original && rows.find((row) => row.id === original.id)
      if (original) assertRecordUnchanged(current, original, '分类')
      const fields = prepareCategory(rows, draft, current)
      const item = { ...current, ...fields, id: current?.id ?? createId() }
      if (current && !isV5Default(current)) delete item.defaultOrigin
      if (current) {
        await db.categories.put(item)
        if (checkDefaults) await completeCategories(tx)
      } else await db.categories.add(item)
      return item
    })
    publishLedgerSync('mutation')
    return result
  },
  totals: async (month: string) => {
    const { income, expense } = summarize(await entries(month))
    return { income, expense }
  },
}
