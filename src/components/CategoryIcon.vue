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
const props = defineProps<{ icon?: string; refund?: boolean }>()
const option = computed(() => resolveCategoryIcon(props.icon))
const symbol = computed(() =>
  props.refund ? Undo2 : option.value ? symbols[option.value.id] : CircleQuestionMark,
)
</script>

<template>
  <span class="category-glyph" aria-hidden="true" :data-icon="refund ? 'refund' : (option?.id ?? 'unknown')">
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
.category-glyph[data-icon='utensils'],
.category-glyph[data-icon='apple'] {
  --icon-tone: #bd5916;
}
.category-glyph[data-icon='coffee'],
.category-glyph[data-icon='briefcase-business'],
.category-glyph[data-icon='printer'],
.category-glyph[data-icon='book-marked'] {
  --icon-tone: #966037;
}
.category-glyph[data-icon='car-front'],
.category-glyph[data-icon='car'],
.category-glyph[data-icon='plane'],
.category-glyph[data-icon='briefcase'],
.category-glyph[data-icon='graduation-cap'],
.category-glyph[data-icon='book-open'] {
  --icon-tone: #2867b3;
}
.category-glyph[data-icon='shopping-bag'],
.category-glyph[data-icon='shirt'],
.category-glyph[data-icon='laptop'],
.category-glyph[data-icon='smartphone'],
.category-glyph[data-icon='music'] {
  --icon-tone: #754ab8;
}
.category-glyph[data-icon='gamepad-2'],
.category-glyph[data-icon='ferris-wheel'],
.category-glyph[data-icon='clapperboard'],
.category-glyph[data-icon='hand-heart'],
.category-glyph[data-icon='gift'],
.category-glyph[data-icon='users'],
.category-glyph[data-icon='piggy-bank'] {
  --icon-tone: #b33e78;
}
.category-glyph[data-icon='heart-pulse'],
.category-glyph[data-icon='pill'],
.category-glyph[data-icon='heart'] {
  --icon-tone: #ac3949;
}
.category-glyph[data-icon='baby'],
.category-glyph[data-icon='shopping-basket'],
.category-glyph[data-icon='trophy'],
.category-glyph[data-icon='paw-print'] {
  --icon-tone: #986500;
}
.category-glyph[data-icon='phone'],
.category-glyph[data-icon='wifi'],
.category-glyph[data-icon='chart-no-axes-combined'] {
  --icon-tone: #087389;
}
.category-glyph[data-icon='shapes'],
.category-glyph[data-icon='ellipsis'],
.category-glyph[data-icon='unknown'] {
  --icon-tone: #53647c;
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
</style>
