import type { Transaction } from './types'
import { normalizeProjectName, projectMatchKey } from './project'

export interface ProjectSuggestion {
  name: string
  count: number
  lastDate: string
  lastTime?: string
  /** 来自导入备注“原项目：…”的旧名称，仅用于搜索，不单独作为项目。 */
  aliases: string[]
}

export interface ProjectSuggestionGroups {
  /** 规范化并去掉首尾空白后的查询词 */
  query: string
  /** 空查询：按使用次数降序的常用项目 Top 6 */
  frequent: ProjectSuggestion[]
  /** 空查询：最近使用的项目 Top 5，已去掉常用组中出现的项目 */
  recent: ProjectSuggestion[]
  /** 非空查询：按相关度和使用次数排序的历史项目匹配 */
  matches: ProjectSuggestion[]
}

export interface ProjectSuggestionOptions {
  frequentLimit?: number
  recentLimit?: number
  matchLimit?: number
}

type RecencyFields = Pick<Transaction, 'date' | 'time' | 'createdAt'>

function compareRecency(a: RecencyFields, b: RecencyFields): number {
  const byDate = b.date.localeCompare(a.date)
  if (byDate !== 0) return byDate
  const aHasTime = Boolean(a.time)
  const bHasTime = Boolean(b.time)
  if (aHasTime && bHasTime && a.time !== b.time) return b.time!.localeCompare(a.time!)
  if (aHasTime !== bHasTime) return aHasTime ? -1 : 1
  return b.createdAt - a.createdAt
}

const ORIGINAL_PROJECT_PATTERN = /原项目：(.+?)(?= · 原项目：|$)/g

/** 导入时追加到备注里的原项目名，可帮助用户用旧名称找回归并后的项目。 */
export function originalProjectAliases(note: string): string[] {
  const aliases: string[] = []
  for (const match of note.matchAll(ORIGINAL_PROJECT_PATTERN)) {
    const alias = normalizeProjectName(match[1] ?? '')
    if (alias) aliases.push(alias)
  }
  return aliases
}

function isSubsequence(query: string, target: string): boolean {
  let index = 0
  for (const char of target) {
    if (char === query[index]) index += 1
    if (index === query.length) return true
  }
  return query.length === 0
}

function matchScore(query: string, candidate: string): number | null {
  const value = candidate.toLocaleLowerCase()
  if (value === query) return 0
  if (value.startsWith(query)) return 1
  if (value.includes(query)) return 2
  if (isSubsequence(query, value)) return 3
  return null
}

interface MutableEntry extends ProjectSuggestion {
  latest: RecencyFields
  aliasSet: Set<string>
}

/** 直接从 transactions.project 聚合；不建表，不看分类，也不让无项目记录参与。 */
export function buildProjectHistory(transactions: readonly Transaction[]): ProjectSuggestion[] {
  const oldestFirst = [...transactions].sort((a, b) => compareRecency(b, a))
  const entries = new Map<string, MutableEntry>()
  for (const transaction of oldestFirst) {
    const name = normalizeProjectName(transaction.project ?? '')
    if (!name) continue
    const key = projectMatchKey(name)
    const aliases = originalProjectAliases(transaction.note ?? '')
    const existing = entries.get(key)
    if (!existing) {
      entries.set(key, {
        name, count: 1, lastDate: transaction.date, ...(transaction.time ? { lastTime: transaction.time } : {}),
        latest: transaction, aliases: [], aliasSet: new Set(aliases),
      })
      continue
    }
    existing.count += 1
    // oldestFirst 处理到最后的就是该项目最新的一次使用；更晚的记录覆盖展示名称和时间。
    if (compareRecency(transaction, existing.latest) <= 0) {
      existing.latest = transaction
      existing.name = name
      existing.lastDate = transaction.date
      if (transaction.time) existing.lastTime = transaction.time; else delete existing.lastTime
    }
    for (const alias of aliases) existing.aliasSet.add(alias)
  }
  return [...entries.values()].map(({ latest: _latest, aliasSet, ...entry }) => ({ ...entry, aliases: [...aliasSet] }))
}

export function suggestProjects(
  transactions: readonly Transaction[],
  query: string,
  options: ProjectSuggestionOptions = {},
): ProjectSuggestionGroups {
  const frequentLimit = Math.max(0, options.frequentLimit ?? 6)
  const recentLimit = Math.max(0, options.recentLimit ?? 5)
  const matchLimit = Math.max(0, options.matchLimit ?? 8)
  const history = buildProjectHistory(transactions)
  const normalizedQuery = normalizeProjectName(query)
  const needle = normalizedQuery.toLocaleLowerCase()

  if (!needle) {
    const byRecentUse = (a: ProjectSuggestion, b: ProjectSuggestion) => compareRecency(
      { date: a.lastDate, time: a.lastTime, createdAt: 0 },
      { date: b.lastDate, time: b.lastTime, createdAt: 0 },
    ) || a.name.localeCompare(b.name, 'zh-CN')
    const frequent = [...history].sort((a, b) => b.count - a.count || byRecentUse(a, b)).slice(0, frequentLimit)
    const frequentNames = new Set(frequent.map(item => projectMatchKey(item.name)))
    const recent = [...history]
      .sort(byRecentUse)
      .filter(item => !frequentNames.has(projectMatchKey(item.name)))
      .slice(0, recentLimit)
    return { query: '', frequent, recent, matches: [] }
  }

  const matches = history
    .map(item => {
      const scores = [item.name, ...item.aliases].map(candidate => matchScore(needle, candidate)).filter((score): score is number => score !== null)
      return { item, score: scores.length ? Math.min(...scores) : null }
    })
    .filter((candidate): candidate is { item: ProjectSuggestion; score: number } => candidate.score !== null)
    .sort((a, b) => a.score - b.score || b.item.count - a.item.count || a.item.name.localeCompare(b.item.name, 'zh-CN'))
    .slice(0, matchLimit)
    .map(candidate => candidate.item)
  return { query: normalizedQuery, frequent: [], recent: [], matches }
}

export function projectNamesFromSuggestions(groups: ProjectSuggestionGroups): string[] {
  const names = [...groups.frequent, ...groups.recent, ...groups.matches].map(item => item.name)
  return [...new Set(names)]
}
