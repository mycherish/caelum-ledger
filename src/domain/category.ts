import { graphemes, visibleText } from './graphemes'
import { DEFAULT_CATEGORIES, V3_DEFAULT_CATEGORIES, V5_CATEGORY_ADDITIONS } from './categories'
import { isCategoryIcon } from './category-icons'
import type { Category } from './types'

export const CATEGORY_NAME_LIMIT = 12
const originalDefaultIds = new Set(V3_DEFAULT_CATEGORIES.map((item) => item.id))

function matchesV5Definition(row: Category): boolean {
  return V5_CATEGORY_ADDITIONS.some((item) => item.id === row.id && sameCategoryName(item, row))
}

export function isV5Default(row: Category): boolean {
  return row.defaultOrigin === 'v5' && matchesV5Definition(row)
}

/**
 * 来源标记只由当前版本补入的两项使用。缺失标记代表历史数据，不能反向猜测来源。
 * 运行时仍可能读到旧脚本或未来版本写入的未知值，必须保留并按异常处理，不能静默丢弃。
 * v5 标记与名称失配则视为旧页面改写后的遗留标记，编辑时会按自定义分类处理并清除。
 */
export function hasInvalidDefaultOrigin(row: Category): boolean {
  const origin = (row as Category & { defaultOrigin?: unknown }).defaultOrigin
  return origin !== undefined && origin !== 'v5'
}

function sameCategoryName(a: Category, b: Category): boolean {
  return a.type === b.type && nameKey(a.name) === nameKey(b.name)
}

export function occupiesV5Name(row: Category): boolean {
  return V5_CATEGORY_ADDITIONS.some((item) => sameCategoryName(item, row))
}

export function isDefaultCategory(row: Category): boolean {
  return originalDefaultIds.has(row.id) || isV5Default(row)
}

export function planV5Categories(rows: readonly Category[]) {
  // 空分类表沿用首次初始化规则，避免补入两项后跳过原有 17 项。
  const missing: Category[] = []
  const conflicts: Category[] = []
  for (const item of rows.length ? V5_CATEGORY_ADDITIONS : DEFAULT_CATEGORIES) {
    const existing = rows.find((row) => row.id === item.id)
    if (existing) {
      if (!sameCategoryName(existing, item)) conflicts.push(item)
    } else if (!rows.some((row) => sameCategoryName(row, item))) {
      missing.push(originalDefaultIds.has(item.id) ? { ...item } : { ...item, defaultOrigin: 'v5' })
    }
  }
  return { missing, conflicts }
}

export type CategoryDraft = Pick<Category, 'type' | 'name' | 'icon' | 'isActive'>

function nameKey(name: string): string {
  return visibleText(name.normalize('NFKC'))
    .replace(/\uFE0F/g, '')
    .toLowerCase()
}

export class CategoryNameError extends Error {}

export function validateCategoryName(peers: readonly Category[], draft: CategoryDraft, original?: Category): string {
  const { isActive } = draft
  const renamed = !original || draft.name !== original.name
  const name = renamed ? visibleText(draft.name) : original.name
  if (renamed || (isActive && !original?.isActive)) {
    const cleaned = visibleText(name)
    if (!/[^\p{M} ]/u.test(cleaned) || [...graphemes(cleaned)].length > CATEGORY_NAME_LIMIT) {
      throw new CategoryNameError(`分类名称需为 1～${CATEGORY_NAME_LIMIT} 个字符`)
    }
    const key = nameKey(name)
    const duplicate = peers.find((row) => nameKey(row.name) === key)
    if (duplicate) throw new CategoryNameError(duplicate.isActive ? '已有同名分类' : '已有同名停用分类，请恢复使用')
  }
  return name
}

/** 只校验新增或变更的值，允许旧分类在保留原名、原图标的情况下单独修改另一项。 */
export function prepareCategory(
  rows: readonly Category[],
  draft: CategoryDraft,
  original?: Category,
): Omit<Category, 'id'> {
  const { type, icon, isActive } = draft
  if (type !== 'expense' && type !== 'income') throw new Error('分类类型无效')
  if (typeof isActive !== 'boolean' || (!original && !isActive)) throw new Error('分类启用状态无效')
  if (original && original.type !== type) throw new Error('不能更改分类类型')
  if (original && hasInvalidDefaultOrigin(original)) throw new Error('分类来源标记无效，请先导出诊断备份')
  if (original && isDefaultCategory(original)) {
    const recovering = isV5Default(original) && !original.isActive && isActive
    if (draft.name !== original.name || (isActive !== original.isActive && !recovering)) {
      throw new Error('默认分类只能修改图标')
    }
  }
  if (!isCategoryIcon(icon) && (!original || icon !== original.icon)) throw new Error('请选择目录中的图标')

  const peers = rows.filter((row) => row.type === type && row.id !== original?.id)
  const name = validateCategoryName(peers, draft, original)
  const sortOrder = original?.sortOrder ?? peers.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
  if (!Number.isSafeInteger(sortOrder)) throw new Error('分类排序已超出范围')
  return { name, icon, type, isActive, sortOrder }
}
