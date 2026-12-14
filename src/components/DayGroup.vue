<script setup lang="ts">
import { computed } from 'vue'
import { formatFen } from '../domain/money'

/**
 * 日期分组：日期标题 + 当天记录数 + 当天支出合计 + 近不透明卡片（子行由页面传入）。
 * 不含任何业务监听：行点击/删除由页面在插槽里直接绑定（05 §5.2）。
 */
const props = defineProps<{
  /** 已格式化的日期标题，如「今天 · 周日」 */
  label: string
  /** 当天记录条数 */
  count: number
  /** 当天支出合计（分）；只含支出 */
  total: number
}>()

const hasExpense = computed(() => props.total > 0)
const totalText = computed(() => (hasExpense.value ? `−¥${formatFen(props.total)}` : '—'))
const totalAria = computed(() =>
  hasExpense.value ? `当日支出合计 ${formatFen(props.total)} 元` : '当日没有支出',
)
</script>

<template>
  <section class="cl-day">
    <header class="cl-day-head">
      <h3 class="cl-day-title">{{ label }}</h3>
      <p class="cl-day-meta">
        <span class="cl-day-count">{{ count }} 笔</span>
        <span class="cl-day-total cl-money" :aria-label="totalAria">{{ totalText }}</span>
      </p>
    </header>
    <div class="cl-card" role="list">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.cl-day {
  margin-top: var(--cl-space-6);
}

.cl-day-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--cl-space-2);
  padding-inline: var(--cl-space-1);
  margin-bottom: var(--cl-space-2);
}

.cl-day-title {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-3);
}

.cl-day-meta {
  display: flex;
  align-items: baseline;
  gap: var(--cl-space-2);
  white-space: nowrap;
}

.cl-day-count {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  color: var(--cl-text-4);
}

.cl-day-total {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-3);
  font-variant-numeric: var(--cl-num-variant);
}
</style>
