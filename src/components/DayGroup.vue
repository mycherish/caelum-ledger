<script setup lang="ts">
import { useLedgerSession } from '../composables/useLedgerSession'
import { computed } from 'vue'
import { formatFen } from '../domain/money'

/**
 * 日期分组：日期标题 + 当天记录数 + 当天支出合计 + 近不透明卡片（子行由页面传入）。
 * 不含任何业务监听：行点击/删除由页面在插槽里直接绑定（05 §5.2）。
 */
const { hidden } = useLedgerSession()
const props = defineProps<{
  /** 已格式化的日期标题，如「今天 · 周日」 */
  label: string
  /** 当天记录条数 */
  count: number
  /** 当天净支出，负数表示净退回 */
  total: number
  hasRefund?: boolean
}>()

const totalText = computed(() => {
  if (hidden.value) return '••••'
  if (props.total < 0) return `净退回 +¥${formatFen(-props.total)}`
  if (props.total === 0) return props.hasRefund ? '¥0.00' : '—'
  return `−¥${formatFen(props.total)}`
})
const totalAria = computed(() => {
  if (hidden.value) return '金额已隐藏'
  if (props.total < 0) return `当日净退回 ${formatFen(-props.total)} 元`
  if (props.hasRefund) return `当日净支出 ${formatFen(props.total)} 元`
  return props.total ? `当日支出合计 ${formatFen(props.total)} 元` : '当日没有支出'
})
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
  margin-top: var(--cl-space-1);
}

.cl-day + .cl-day {
  margin-top: var(--cl-space-4);
}

.cl-day .cl-card {
  box-shadow: var(--cl-shadow-1);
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
  flex-wrap: wrap;
  justify-content: flex-end;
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
