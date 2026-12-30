<script lang="ts">
import {
  Utensils,
  Apple,
  Coffee,
  CarFront,
  ShoppingBag,
  House,
  ShoppingBasket,
  Shirt,
  Car,
  Smartphone,
  HousePlus,
  Baby,
  PawPrint,
  HeartPulse,
  Pill,
  Heart,
  Dumbbell,
  Leaf,
  BriefcaseBusiness,
  GraduationCap,
  BookOpen,
  BookMarked,
  Laptop,
  Phone,
  Wifi,
  Printer,
  Gamepad2,
  Plane,
  FerrisWheel,
  Clapperboard,
  Music,
  Users,
  HandHeart,
  Gift,
  Wallet,
  Trophy,
  Briefcase,
  ChartNoAxesCombined,
  Banknote,
  PiggyBank,
  BadgePercent,
  Shapes,
  Ellipsis,
  CircleQuestionMark,
  Undo2,
  type LucideIcon,
} from '@lucide/vue'
import { resolveCategoryIcon, type CategoryIconId } from '../domain/category-icons'

// 静态导入，避免将整套图标打入离线包。目录增加时由类型检查确保映射完整。
const symbols: Record<CategoryIconId, LucideIcon> = {
  utensils: Utensils,
  apple: Apple,
  coffee: Coffee,
  'car-front': CarFront,
  'shopping-bag': ShoppingBag,
  house: House,
  'shopping-basket': ShoppingBasket,
  shirt: Shirt,
  car: Car,
  smartphone: Smartphone,
  'house-plus': HousePlus,
  baby: Baby,
  'paw-print': PawPrint,
  'heart-pulse': HeartPulse,
  pill: Pill,
  heart: Heart,
  dumbbell: Dumbbell,
  leaf: Leaf,
  'briefcase-business': BriefcaseBusiness,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  'book-marked': BookMarked,
  laptop: Laptop,
  phone: Phone,
  wifi: Wifi,
  printer: Printer,
  'gamepad-2': Gamepad2,
  plane: Plane,
  'ferris-wheel': FerrisWheel,
  clapperboard: Clapperboard,
  music: Music,
  users: Users,
  'hand-heart': HandHeart,
  gift: Gift,
  wallet: Wallet,
  trophy: Trophy,
  briefcase: Briefcase,
  'chart-no-axes-combined': ChartNoAxesCombined,
  banknote: Banknote,
  'piggy-bank': PiggyBank,
  'badge-percent': BadgePercent,
  shapes: Shapes,
  ellipsis: Ellipsis,
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { categoryTone } from '../domain/category-icons'
const props = defineProps<{ icon?: string; refund?: boolean }>()
const option = computed(() => resolveCategoryIcon(props.icon))
const symbol = computed(() =>
  props.refund ? Undo2 : option.value ? symbols[option.value.id] : CircleQuestionMark,
)
</script>

<template>
  <span class="category-glyph" aria-hidden="true" :style="{ '--icon-tone': refund ? undefined : categoryTone(option?.id) }" :data-icon="refund ? 'refund' : (option?.id ?? 'unknown')">
    <component :is="symbol" :stroke-width="1.8" size="60%" focusable="false" />
  </span>
</template>

<style scoped>
.category-glyph {
  display: inline-grid;
  flex: none;
  place-items: center;
  overflow: hidden;
  white-space: nowrap;
  inline-size: var(--cl-row-icon);
  block-size: var(--cl-row-icon);
  border-radius: var(--cl-radius-row-icon);

  font-size: var(--cl-fs-subhead);
  line-height: 1;
}

.category-glyph {
  color: var(--icon-tone, var(--cl-accent));
  background: color-mix(in srgb, currentColor 12%, var(--cl-surface));
}
@media (prefers-color-scheme: dark) {
  .category-glyph {
    color: color-mix(in srgb, var(--icon-tone, var(--cl-accent)) 43%, white);
  }
}
[data-theme='iris'] .category-glyph {
  color: color-mix(in srgb, var(--icon-tone, var(--cl-accent)) 43%, white);
}
[data-theme='apricot'] .category-glyph {
  color: var(--icon-tone, var(--cl-accent));
}
</style>
