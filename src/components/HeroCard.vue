<script setup lang="ts">
import { computed } from 'vue'
import { formatFen } from '../domain/money'
import { signedBalanceFen } from '../views/ledger-summary'

/**
 * 本月主卡（HeroCard）：本月支出为主数字，收入 / 结余为双胶囊。
 * 材质是「深绿半透明实色 + 内高光」，**不加 backdrop-filter**（05 §4.4）。
 */
const props = defineProps<{
  /** 本月支出（分） */
  expense: number
  refunded?: number
  /** 本月收入（分） */
  income: number
  /** 结余（分）= 收入 − 支出，可为负 */
  balance: number
}>()

const caption = computed(() => props.expense < 0 ? '本月净退回' : props.refunded ? '本月净支出' : '本月支出')
const expenseText = computed(() => formatFen(Math.abs(props.expense)))
const incomeText = computed(() => `¥${formatFen(props.income)}`)
const balanceText = computed(() => signedBalanceFen(props.balance))
const expenseAria = computed(() => `${caption.value} ${expenseText.value} 元`)
</script>

<template>
  <section class="cl-hero" aria-labelledby="cl-hero-caption">
    <p id="cl-hero-caption" class="cl-hero-caption">{{ caption }}</p>
    <p class="cl-hero-amount cl-money" :aria-label="expenseAria">
      <span class="cl-hero-currency" aria-hidden="true">¥</span>
      <span aria-hidden="true">{{ expenseText }}</span>
    </p>

    <p v-if="refunded" class="cl-hero-caption cl-money">支出 ¥{{ formatFen(expense + refunded) }} · 退款 ¥{{ formatFen(refunded) }}</p>
    <dl class="cl-hero-chips">
      <div class="cl-hero-chip">
        <dt>收入</dt>
        <dd class="cl-money">{{ incomeText }}</dd>
      </div>
      <div class="cl-hero-chip">
        <dt>结余</dt>
        <dd class="cl-money">{{ balanceText }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.cl-hero {
  min-height: var(--cl-hero-min-height);
  padding: var(--cl-space-5) var(--cl-space-5) var(--cl-space-4);
  border: 1px solid var(--cl-material-green-border);
  border-radius: var(--cl-radius-xl);
  background: var(--cl-material-green);
  box-shadow: var(--cl-shadow-3), inset 0 1px 0 var(--cl-material-green-sheen);
  color: var(--cl-text-on-material);
}

.cl-hero-caption {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-on-material);
}

.cl-hero-amount {
  display: flex;
  align-items: baseline;
  gap: var(--cl-space-1);
  margin-top: var(--cl-space-1);
  font-size: var(--cl-fs-money-xl);
  line-height: var(--cl-lh-money-xl);
  letter-spacing: var(--cl-ls-money-xl);
  font-weight: var(--cl-weight-bold);
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
  word-break: keep-all;
}

.cl-hero-currency {
  font-size: var(--cl-fs-title-2);
  line-height: var(--cl-lh-title-2);
  font-weight: var(--cl-weight-semibold);
}

.cl-hero-chips {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--cl-space-2);
  margin: var(--cl-space-4) 0 0;
}

.cl-hero-chip {
  display: grid;
  gap: var(--cl-space-1);
  padding: var(--cl-space-2) var(--cl-space-3);
  border: 1px solid var(--cl-material-green-border);
  border-radius: var(--cl-radius-md);
}

.cl-hero-chip dt {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  color: var(--cl-text-on-material);
}

.cl-hero-chip dd {
  margin: 0;
  /* 窄屏仍保留双胶囊，只随宽度微调金额字号，避免卡片被拉成长条。 */
  font-size: clamp(14px, 4.4vw, var(--cl-fs-money-m));
  line-height: var(--cl-lh-money-m);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-on-material);
}

@media (max-width: 359px) {
  .cl-hero { padding: var(--cl-space-4); }
  .cl-hero-chips { gap: var(--cl-space-1); margin-top: var(--cl-space-3); }
  .cl-hero-chip { padding: var(--cl-space-2); }
}
</style>
