import type { Category } from './types'

const EXPENSE_NAMES = ['餐饮', '交通', '购物', '居住', '娱乐', '医疗', '日用百货', '其他', '数码产品', '通讯', '工作', '孩子']
const EXPENSE_ICONS = ['餐', '行', '购', '住', '娱', '医', '用', '其', '数', '讯', '工', '孩']
const INCOME_NAMES = ['工资', '奖金', '兼职', '理财', '其他']
const INCOME_ICONS = ['薪', '奖', '兼', '理', '其']

export const DEFAULT_CATEGORIES: readonly Category[] = [
  ...EXPENSE_NAMES.map((name, index) => ({ id: `expense-${index}`, name, type: 'expense' as const, icon: EXPENSE_ICONS[index], sortOrder: index, isActive: true })),
  ...INCOME_NAMES.map((name, index) => ({ id: `income-${index}`, name, type: 'income' as const, icon: INCOME_ICONS[index], sortOrder: index, isActive: true }))
]
