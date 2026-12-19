import { graphemes, visibleText } from './graphemes'

/** 只约束新选择。账本和备份中已有的图标不依赖目录。 */
export const categoryIconGroups = [
  { name: '日常生活', icons: '餐食饮行购住用衣车电' },
  { name: '家庭与健康', icons: '家孩宠医药护健养' },
  { name: '工作与学习', icons: '工学书课数讯网办' },
  { name: '休闲与社交', icons: '娱旅游影音友情礼' },
  { name: '收入与其他', icons: '薪奖兼理收金福杂其' },
] as const

const selectable = new Set(categoryIconGroups.flatMap((group) => [...group.icons]))

export function isCategoryIcon(value: string): boolean {
  return selectable.has(value)
}

export function displayCategoryIcon(value?: string): string {
  if (value && isCategoryIcon(value)) return value
  for (const glyph of graphemes(visibleText(value ?? ''))) {
    if (/[^\p{M} ]/u.test(glyph)) return glyph
  }
  return '其'
}
