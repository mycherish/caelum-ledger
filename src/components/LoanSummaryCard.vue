<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { formatFen } from '../domain/money'
import { loanRepository } from '../repositories/loan'
import { subscribeLedgerSync } from '../services/ledger-sync'

const visible = ref(false)
const remaining = ref(0)
const pendingCount = ref(0)
const overdueCount = ref(0)
let stopSync: (() => void) | undefined
async function load() {
  try {
    visible.value = await loanRepository.enabled()
    if (!visible.value) return
    const summary = await loanRepository.summary()
    remaining.value = summary.remaining
    pendingCount.value = summary.pendingCount
    overdueCount.value = summary.overdueCount
  } catch {
    visible.value = false
  }
}
onMounted(() => {
  void load()
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') void load()
  })
})
onUnmounted(() => stopSync?.())
</script>

<template>
  <RouterLink v-if="visible" class="loan-summary-card" to="/loans">
    <span class="loan-summary-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4.5 7.5h15v12h-15z" /><path d="M4.5 7.5 7 4.5h10l2.5 3" /><path d="M8 11.5h8" />
      </svg>
    </span>
    <span class="loan-summary-copy">
      <strong>借贷管理</strong>
      <small>{{ pendingCount ? `${pendingCount} 笔待归还` : '暂无待归还' }}<span v-if="overdueCount"> · {{ overdueCount }} 笔逾期</span></small>
    </span>
    <span class="loan-summary-amount">¥{{ formatFen(remaining) }}</span>
    <span class="loan-summary-arrow" aria-hidden="true">›</span>
  </RouterLink>
</template>

<style scoped>
.loan-summary-card {
  display: flex;
  align-items: center;
  min-height: 64px;
  gap: var(--cl-space-2);
  margin-top: var(--cl-space-4);
  padding: var(--cl-space-2) var(--cl-space-3);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  color: var(--cl-text-1);
  box-shadow: var(--cl-shadow-1);
  text-decoration: none;
}
.loan-summary-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--cl-radius-md);
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
}
.loan-summary-copy {
  display: grid;
  min-width: 0;
  flex: 1 1 auto;
  gap: 2px;
}
.loan-summary-copy strong {
  font-size: var(--cl-fs-subhead);
  font-weight: var(--cl-weight-semibold);
}
.loan-summary-copy small {
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.loan-summary-amount {
  flex: none;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-headline);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  white-space: nowrap;
}
.loan-summary-arrow {
  flex: none;
  color: var(--cl-text-4);
  font-size: 24px;
  line-height: 1;
}
</style>
