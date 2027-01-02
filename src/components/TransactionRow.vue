<script setup lang="ts">
import { useLedgerSession } from '../composables/useLedgerSession'
import { computed } from 'vue'
import CategoryIcon from './CategoryIcon.vue'
import { formatFen } from '../domain/money'
import { signedFen } from '../views/ledger-summary'
import { loanPrincipalLabel, type LoanPrincipalLink } from '../domain/loan-movement'
import type { LedgerEntry, RefundSummary } from '../domain/types'

/**
 * 账单行：分类标识 + 分类名 + 备注 + 金额。
 * 整行是唯一的编辑入口（点击打开记账 Sheet）；删除在 1.4.4 已迁移到编辑态头部，
 * 列表行不再提供删除按钮（避免误触与重复入口）。
 */
const { hidden } = useLedgerSession()
const props = defineProps<{
  id: string
  /** 分类名 */
  name: string
  /** 分类图标 ID 或历史值 */
  icon: string
  note: string
  /** 可选项目；有项目时作为主标题，分类名退到副信息 */
  project?: string
  /** 可选本地时间 HH:mm */
  time?: string
  /** 金额（分，正整数） */
  amount: number
  type: LedgerEntry['type']
  refundId?: string
  refundSummary?: RefundSummary
  loanPrincipal?: LoanPrincipalLink
}>()

const emit = defineEmits<{
  edit: [id: string, refundId?: string]
}>()

function edit() {
  if (props.refundId) emit('edit', props.id, props.refundId)
  else emit('edit', props.id)
}

const hasNote = computed(() => props.note.trim().length > 0)
const displayName = computed(() => props.project?.trim() || props.name)
const noteLabel = computed(() => (hasNote.value ? props.note.trim() : '无备注'))
const subtitle = computed(() => {
  const parts: string[] = []
  const summary = props.refundSummary
  if (props.loanPrincipal) parts.push(loanPrincipalLabel(props.loanPrincipal.movement))
  else if (props.type === 'refund') parts.push('退款')
  if (summary && !hidden.value) {
    parts.push(summary.remaining === 0 ? '已全额退款' : `已退 ¥${formatFen(summary.refunded)}`)
    if (summary.count > 1) parts.push(`${summary.count} 次`)
  }
  if (props.time) parts.push(props.time)
  if (props.project?.trim() && props.name) parts.push(props.name)
  if (hasNote.value) parts.push(props.note.trim())
  return parts.join(' · ')
})
const typeLabel = computed(() =>
  props.loanPrincipal
    ? loanPrincipalLabel(props.loanPrincipal.movement)
    : ({ income: '收入', expense: '支出', refund: '退款' })[props.type],
)
const amountText = computed(() => hidden.value ? '••••' : props.loanPrincipal ? `↔¥${formatFen(props.amount)}` : signedFen(props.amount, props.type))
const rowAria = computed(() => hidden.value ? `${displayName.value}，金额已隐藏` : `编辑：${displayName.value}，${subtitle.value || noteLabel.value}，${typeLabel.value} ${formatFen(props.amount)} 元`)
</script>

<template>
  <div class="cl-row-item" role="listitem">
    <button class="cl-row-main" type="button" :aria-label="rowAria" @click="edit">
      <CategoryIcon class="cl-row-icon" :icon="icon" :refund="type === 'refund'" />
      <span class="cl-row-text" aria-hidden="true">
        <b class="cl-row-title">{{ displayName }}</b>
        <small v-if="subtitle" class="cl-row-note" :title="subtitle">{{ subtitle }}</small>
      </span>
      <span
        class="cl-row-amount cl-money"
        :class="`cl-row-amount--${loanPrincipal ? 'loan' : type}`"
        aria-hidden="true"
      >
        {{ amountText }}
      </span>
    </button>
  </div>
</template>

<style scoped>
.cl-row-item {
  position: relative;
  display: flex;
  align-items: stretch;
}

/* 行分隔线：1px 发丝线，左对齐文字起点、右端留白并降低不透明度，最后一行不画。 */
.cl-row-item:not(:last-child)::after {
  content: '';
  position: absolute;
  right: var(--cl-space-4);
  bottom: 0;
  left: calc(var(--cl-space-4) + var(--cl-row-icon) + var(--cl-space-3));
  height: var(--cl-hairline);
  background: var(--cl-line);
  opacity: 0.68;
}

.cl-row-main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: var(--cl-space-3);
  min-width: 0;
  min-height: var(--cl-row-height);
  padding: var(--cl-space-2) var(--cl-space-2) var(--cl-space-2) var(--cl-space-4);
  text-align: left;
  color: var(--cl-text-1);
  -webkit-tap-highlight-color: transparent;
  transition: background-color var(--cl-dur-press) var(--cl-ease-press);
}

.cl-row-main:active {
  background: var(--cl-fill-1);
}

.cl-row-main:focus-visible {
  outline-offset: -2px;
}

.cl-row-text {
  display: grid;
  flex: 1 1 auto;
  gap: var(--cl-space-1);
  min-width: 0;
}

.cl-row-title {
  overflow: hidden;
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
  letter-spacing: var(--cl-ls-headline);
  font-weight: var(--cl-weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cl-row-note {
  overflow: hidden;
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  color: var(--cl-text-4);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cl-row-amount {
  flex: none;
  font-size: var(--cl-fs-money-m);
  line-height: var(--cl-lh-money-m);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
  white-space: nowrap;
  text-align: right;
}

.cl-row-amount--expense {
  color: var(--cl-amount-expense);
}

.cl-row-amount--income {
  color: var(--cl-amount-income);
}

.cl-row-amount--refund {
  color: var(--cl-accent);
}

.cl-row-amount--loan {
  color: var(--cl-text-3);
}

</style>
