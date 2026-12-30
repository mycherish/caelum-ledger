/** id 是新选择的持久化标识。legacy 仅用于解析历史记录和默认分类。 */
export const categoryIconGroups = [
  {
    name: '日常生活',
    icons: [
      { id: 'utensils', label: '餐饮', legacy: '餐' },
      { id: 'apple', label: '食品', legacy: '食' },
      { id: 'coffee', label: '饮品', legacy: '饮' },
      { id: 'car-front', label: '交通', legacy: '行' },
      { id: 'shopping-bag', label: '购物', legacy: '购' },
      { id: 'house', label: '居住', legacy: '住' },
      { id: 'shopping-basket', label: '日用', legacy: '用' },
      { id: 'shirt', label: '服饰', legacy: '衣' },
      { id: 'car', label: '汽车', legacy: '车' },
      { id: 'smartphone', label: '手机', legacy: '电' },
    ],
  },
  {
    name: '家庭与健康',
    icons: [
      { id: 'house-plus', label: '家庭', legacy: '家' },
      { id: 'baby', label: '孩子', legacy: '孩' },
      { id: 'paw-print', label: '宠物', legacy: '宠' },
      { id: 'heart-pulse', label: '医疗', legacy: '医' },
      { id: 'pill', label: '药品', legacy: '药' },
      { id: 'heart', label: '护理', legacy: '护' },
      { id: 'dumbbell', label: '健身', legacy: '健' },
      { id: 'leaf', label: '养生', legacy: '养' },
    ],
  },
  {
    name: '工作与学习',
    icons: [
      { id: 'briefcase-business', label: '工作', legacy: '工' },
      { id: 'graduation-cap', label: '学习', legacy: '学' },
      { id: 'book-open', label: '书籍', legacy: '书' },
      { id: 'book-marked', label: '课程', legacy: '课' },
      { id: 'laptop', label: '数码', legacy: '数' },
      { id: 'phone', label: '通讯', legacy: '讯' },
      { id: 'wifi', label: '网络', legacy: '网' },
      { id: 'printer', label: '办公', legacy: '办' },
    ],
  },
  {
    name: '休闲与社交',
    icons: [
      { id: 'gamepad-2', label: '娱乐', legacy: '娱' },
      { id: 'plane', label: '旅行', legacy: '旅' },
      { id: 'ferris-wheel', label: '游玩', legacy: '游' },
      { id: 'clapperboard', label: '电影', legacy: '影' },
      { id: 'music', label: '音乐', legacy: '音' },
      { id: 'users', label: '朋友', legacy: '友' },
      { id: 'hand-heart', label: '人情', legacy: '情' },
      { id: 'gift', label: '礼物', legacy: '礼' },
    ],
  },
  {
    name: '收入与其他',
    icons: [
      { id: 'wallet', label: '工资', legacy: '薪' },
      { id: 'trophy', label: '奖金', legacy: '奖' },
      { id: 'briefcase', label: '兼职', legacy: '兼' },
      { id: 'chart-no-axes-combined', label: '理财', legacy: '理' },
      { id: 'banknote', label: '收入', legacy: '收' },
      { id: 'piggy-bank', label: '储蓄', legacy: '金' },
      { id: 'badge-percent', label: '福利', legacy: '福' },
      { id: 'shapes', label: '杂项', legacy: '杂' },
      { id: 'ellipsis', label: '其他', legacy: '其' },
    ],
  },
] as const

type CategoryIconOption = (typeof categoryIconGroups)[number]['icons'][number]
export type CategoryIconId = CategoryIconOption['id']

const directory = new Map<string, CategoryIconOption>()
for (const group of categoryIconGroups) {
  for (const option of group.icons) {
    directory.set(option.id, option)
    directory.set(option.legacy, option)
  }
}

export function resolveCategoryIcon(value?: string) {
  return directory.get(value ?? '')
}

export function isCategoryIcon(value: string): value is CategoryIconId {
  return directory.get(value)?.id === value
}

const tones: Partial<Record<CategoryIconId, string>> = {
  'utensils': '#bd5916',
  'apple': '#bd5916',
  'coffee': '#966037',
  'briefcase-business': '#966037',
  'printer': '#966037',
  'book-marked': '#966037',
  'car-front': '#2867b3',
  'car': '#2867b3',
  'plane': '#2867b3',
  'briefcase': '#2867b3',
  'graduation-cap': '#2867b3',
  'book-open': '#2867b3',
  'shopping-bag': '#754ab8',
  'shirt': '#754ab8',
  'laptop': '#754ab8',
  'smartphone': '#754ab8',
  'music': '#754ab8',
  'gamepad-2': '#b33e78',
  'ferris-wheel': '#b33e78',
  'clapperboard': '#b33e78',
  'hand-heart': '#b33e78',
  'gift': '#b33e78',
  'users': '#b33e78',
  'piggy-bank': '#b33e78',
  'heart-pulse': '#ac3949',
  'pill': '#ac3949',
  'heart': '#ac3949',
  'baby': '#986500',
  'shopping-basket': '#986500',
  'trophy': '#986500',
  'paw-print': '#986500',
  'phone': '#087389',
  'wifi': '#087389',
  'chart-no-axes-combined': '#087389',
  'shapes': '#53647c',
  'ellipsis': '#53647c',
  house: '#167763',
}

export function categoryTone(icon?: CategoryIconId): string {
  return icon ? tones[icon] ?? '#226c65' : '#53647c'
}
