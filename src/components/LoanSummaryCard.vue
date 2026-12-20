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
    <div>
      <p class="loan-summary-label">借贷管理</p>
      <strong>待收回 ¥{{ formatFen(remaining) }}</strong>
      <small
        >{{ pendingCount }} 笔待归还<span v-if="overdueCount"> · {{ overdueCount }} 笔逾期</span></small
      >
    </div>
    <span aria-hidden="true">›</span>
  </RouterLink>
</template>

<style scoped>
.loan-summary-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-3);
  margin-top: var(--cl-space-4);
  padding: var(--cl-space-4);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  color: var(--cl-text-1);
  box-shadow: var(--cl-shadow-1);
  text-decoration: none;
}
.loan-summary-card strong,
.loan-summary-card small {
  display: block;
}
.loan-summary-label {
  margin: 0 0 4px;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
}
.loan-summary-card strong {
  font-size: var(--cl-fs-title-3);
}
.loan-summary-card small {
  margin-top: 3px;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
}
.loan-summary-card > span {
  color: var(--cl-text-4);
  font-size: 26px;
}
</style>
