<script setup lang="ts">
import { useLedgerSession } from '../composables/useLedgerSession'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { formatFen } from '../domain/money'
import { loanRepository } from '../repositories/loan'
import { subscribeLedgerSync } from '../services/ledger-sync'

const { hidden } = useLedgerSession()
const visible = ref(false)
const remaining = ref(0)
const pendingCount = ref(0)
const overdueCount = ref(0)
let stopSync: (() => void) | undefined

const amountText = computed(() => hidden.value ? '••••' : formatFen(remaining.value))
const amountSize = computed(() => {
  const length = amountText.value.length
  return length >= 19 ? 'xlong' : length >= 13 ? 'long' : 'normal'
})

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
  <RouterLink v-if="visible" class="loan-summary-card" to="/loans" aria-label="借贷概览">
    <span class="loan-summary-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4.5 7.5h15v12h-15z" /><path d="M4.5 7.5 7 4.5h10l2.5 3" /><path d="M8 11.5h8" />
      </svg>
    </span>
    <span class="loan-summary-copy">
      <strong>借贷</strong>
      <small>{{ pendingCount ? `${pendingCount} 笔待收回` : '暂无待收回' }}<span v-if="overdueCount"> · {{ overdueCount }} 笔逾期</span></small>
    </span>
    <span class="loan-summary-amount-group">
      <span class="loan-summary-amount cl-money" :class="`loan-summary-amount--${amountSize}`">¥{{ amountText }}</span>
    </span>
    <span class="loan-summary-arrow" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5.5 6.5 6.5L9 18.5" /></svg>
    </span>
  </RouterLink>
</template>

<style scoped>
/* 瓷白次卡：只做安静的入口，不夺 Hero 的视觉中心。 */
.loan-summary-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  grid-template-areas: 'icon copy amount arrow';
  align-items: center;
  gap: 2px var(--cl-space-2);
  min-height: 46px;
  margin-top: var(--cl-space-2);
  padding: 6px var(--cl-space-3);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-md);
  background: linear-gradient(180deg, var(--cl-surface) 0%, var(--cl-surface-2) 100%);
  color: var(--cl-text-1);
  box-shadow: var(--cl-shadow-1);
  text-decoration: none;
  transition:
    box-shadow var(--cl-dur-press) var(--cl-ease-press),
    transform var(--cl-dur-press) var(--cl-ease-press);
}

.loan-summary-card:active {
  box-shadow: var(--cl-shadow-pressed);
  transform: scale(0.995);
}

.loan-summary-card:focus-visible {
  outline-offset: 2px;
}

.loan-summary-icon {
  grid-area: icon;
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  color: var(--cl-accent);
}

.loan-summary-copy {
  grid-area: copy;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  gap: 2px var(--cl-space-2);
}

.loan-summary-copy strong {
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-1);
}

.loan-summary-copy small {
  overflow-wrap: anywhere;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
}

.loan-summary-amount-group {
  grid-area: amount;
  display: grid;
  justify-items: end;
  min-width: 0;
  gap: 1px;
}

.loan-summary-amount {
  flex: none;
  color: var(--cl-text-1);
  font-size: 14px;
  line-height: var(--cl-lh-money-m);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.loan-summary-amount--long {
  font-size: clamp(13px, 3.5vw, 15px);
  letter-spacing: -0.03em;
}

.loan-summary-amount--xlong {
  font-size: clamp(11px, 3.05vw, 13px);
  letter-spacing: -0.04em;
}

.loan-summary-arrow {
  grid-area: arrow;
  display: grid;
  place-items: center;
  flex: none;
  width: 16px;
  color: var(--cl-text-3);
}

/* 窄屏仅长金额独占一行，常用金额保留单行布局。 */
@media (max-width: 359px) {
  .loan-summary-card:has(.loan-summary-amount--long, .loan-summary-amount--xlong) {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'icon copy arrow'
      '. amount amount';
    column-gap: var(--cl-space-2);
    padding-inline: var(--cl-space-3);
  }
  .loan-summary-amount-group {
    display: flex;
    align-items: baseline;
    justify-items: start;
    gap: var(--cl-space-2);
    min-width: 0;
  }
  .loan-summary-amount-group .loan-summary-amount {
    min-width: 0;
  }
}
</style>
