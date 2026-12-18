<script setup lang="ts">
import { formatFen } from '../domain/money'
import type { Refund, RefundSummary, Transaction } from '../domain/types'

defineProps<{
  original: Transaction
  category: string
  refunds: Refund[]
  summary: RefundSummary
  limit: number
  refunding: boolean
  editing?: Refund
  busy: boolean
  dirty: boolean
}>()

defineEmits<{
  start: [item?: Refund]
  original: []
  fill: []
}>()
</script>

<template>
  <section class="refund-panel" aria-label="退款">
    <template v-if="refunding">
      <button type="button" class="refund-row" :disabled="busy" @click="$emit('original')">
        <span class="refund-copy">
          <strong>{{ original.project || category }} · ¥{{ formatFen(original.amount) }}</strong>
          <small>
            {{ original.date }} ·
            {{ [original.project && category, original.note].filter(Boolean).join(' · ') || '原支出' }}
          </small>
        </span>
        <span class="refund-link">查看原单 ›</span>
      </button>
      <div class="refund-row">
        <span class="refund-copy">
          <strong>{{ editing ? '本次最多可退' : '剩余可退' }} ¥{{ formatFen(limit) }}</strong>
          <small v-if="editing">其他退款 ¥{{ formatFen(summary.refunded - editing.amount) }}</small>
          <small v-else-if="summary.count">已退 ¥{{ formatFen(summary.refunded) }} · {{ summary.count }} 次</small>
          <small v-else>直接输入金额可部分退款</small>
        </span>
        <button type="button" class="refund-link" :disabled="busy" @click="$emit('fill')">全部退款</button>
      </div>
    </template>

    <template v-else>
      <div class="refund-row">
        <span class="refund-copy">
          <strong v-if="!summary.remaining">已全额退款</strong>
          <strong v-else-if="summary.count">已退 ¥{{ formatFen(summary.refunded) }}</strong>
          <strong v-else>可退 ¥{{ formatFen(summary.remaining) }}</strong>
          <small v-if="dirty">请先保存账单修改</small>
          <small v-else-if="summary.count">
            共 {{ summary.count }} 次 · 剩余可退 ¥{{ formatFen(summary.remaining) }}
          </small>
        </span>
        <button
          v-if="summary.remaining"
          class="refund-link"
          type="button"
          :disabled="busy || dirty"
          @click="$emit('start')"
        >
          记录退款
        </button>
      </div>
      <details v-if="summary.count">
        <summary>退款明细（{{ summary.count }}）</summary>
        <button
          v-for="item in refunds"
          :key="item.id"
          class="refund-row"
          type="button"
          :disabled="busy || dirty"
          @click="$emit('start', item)"
        >
          <span class="refund-copy">
            <strong>{{ item.date }} {{ item.time }}</strong>
            <small v-if="item.note">{{ item.note }}</small>
          </span>
          <span class="refund-link cl-money">+¥{{ formatFen(item.amount) }} ›</span>
        </button>
      </details>
    </template>
  </section>
</template>

<style scoped>
.refund-panel {
  border-block: var(--cl-hairline) solid var(--cl-line);
  font-size: var(--cl-fs-subhead);
  font-variant-numeric: var(--cl-num-variant);
}
.refund-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-2);
  width: 100%;
  text-align: start;
  min-height: var(--cl-hit-min);
}
.refund-copy {
  display: grid;
  min-width: 0;
  gap: var(--cl-space-1);
  padding-block: var(--cl-space-2);
  overflow-wrap: anywhere;
}
.refund-copy strong {
  font-weight: var(--cl-weight-medium);
}
.refund-copy small {
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
}
.refund-link,
summary {
  color: var(--cl-accent);
  min-height: var(--cl-hit-min);
  line-height: var(--cl-hit-min);
  font-weight: var(--cl-weight-semibold);
  cursor: pointer;
}
.refund-link {
  flex: none;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
button:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--cl-accent);
  outline-offset: 1px;
}
.refund-row + .refund-row,
details {
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}
</style>
