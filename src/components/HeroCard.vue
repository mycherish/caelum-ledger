<script setup lang="ts">
import { computed } from 'vue'
import { formatFen } from '../domain/money'

/**
 * 本月主卡（HeroCard）：以「本月结余」为主数字，收入/支出退为卡内次要信息。
 * 午夜蓝渐变 + 局部光晕 + 细内高光；普通材质，不使用 backdrop-filter。
 * 业务口径不变：结余 = 收入 − 净支出，退款仍按到账月冲减支出。
 */
const props = defineProps<{
  /** 本月净支出（分）；负数表示本月净退回 */
  expense: number
  refunded?: number
  /** 本月收入（分） */
  income: number
  /** 结余（分）= 收入 − 支出，可为负 */
  balance: number
}>()

const balanceDigits = computed(() => formatFen(Math.abs(props.balance)))
const balanceTone = computed(() => props.balance < 0 ? 'negative' : props.balance === 0 ? 'zero' : 'positive')
const balanceStatus = computed(() => {
  if (balanceTone.value === 'negative') return '本月超支'
  if (balanceTone.value === 'zero') return '收支相抵'
  return '有结余'
})
const balanceAria = computed(() =>
  `本月结余 ${props.balance < 0 ? '负 ' : ''}${formatFen(Math.abs(props.balance))} 元`,
)
const amountSize = computed(() => {
  const length = balanceDigits.value.length
  return length >= 13 ? 'xlong' : length >= 10 ? 'long' : 'normal'
})
const incomeText = computed(() => `¥${formatFen(props.income)}`)
const expenseLabel = computed(() => props.expense < 0 ? '净退回' : props.refunded ? '净支出' : '支出')
const expenseMark = computed(() => props.expense < 0 ? '+' : '−')
const expenseText = computed(() => `${props.expense < 0 ? '+' : ''}¥${formatFen(Math.abs(props.expense))}`)
const refundNote = computed(() =>
  props.refunded
    ? `原支出 ¥${formatFen(props.expense + props.refunded)} · 退款 ¥${formatFen(props.refunded)}`
    : '',
)
const metricSize = computed(() => {
  const length = Math.max(incomeText.value.length, expenseText.value.length)
  return length >= 15 ? 'xlong' : length >= 11 ? 'long' : 'normal'
})
</script>

<template>
  <section class="cl-hero" :data-tone="balanceTone" aria-labelledby="cl-hero-caption">
    <div class="cl-hero-top">
      <div class="cl-hero-heading">
        <p id="cl-hero-caption" class="cl-hero-caption">本月结余</p>
        <p class="cl-hero-kicker">MONTHLY BALANCE</p>
      </div>
      <span class="cl-hero-status">{{ balanceStatus }}</span>
    </div>

    <p
      class="cl-hero-amount cl-money"
      :class="`cl-hero-amount--${amountSize}`"
      :aria-label="balanceAria"
    >
      <span v-if="balance < 0" class="cl-hero-sign" aria-hidden="true">−</span>
      <span class="cl-hero-currency" aria-hidden="true">¥</span>
      <span class="cl-hero-digits" aria-hidden="true">{{ balanceDigits }}</span>
    </p>

    <p v-if="refunded" class="cl-hero-refund cl-money">{{ refundNote }}</p>

    <dl class="cl-hero-chips" :class="`cl-hero-chips--${metricSize}`">
      <div class="cl-hero-chip cl-hero-chip--income">
        <dt><span class="cl-hero-chip-mark" aria-hidden="true">+</span><span>收入</span></dt>
        <dd class="cl-money">{{ incomeText }}</dd>
      </div>
      <div class="cl-hero-chip cl-hero-chip--expense">
        <dt><span class="cl-hero-chip-mark" aria-hidden="true">{{ expenseMark }}</span><span>{{ expenseLabel }}</span></dt>
        <dd class="cl-money">{{ expenseText }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.cl-hero {
  position: relative;
  isolation: isolate;
  min-height: var(--cl-hero-min-height);
  padding: 18px;
  overflow: hidden;
  border: 1px solid var(--cl-hero-border);
  border-radius: var(--cl-radius-xl);
  background:
    radial-gradient(74% 92% at 104% 2%, var(--cl-hero-glow-gold) 0%, transparent 54%),
    radial-gradient(96% 122% at 6% -18%, var(--cl-hero-glow-ice) 0%, transparent 58%),
    var(--cl-hero-surface);
  box-shadow: var(--cl-shadow-hero);
  color: var(--cl-text-on-material);
}

/* 右上柔光球 + 细环：都是材质的一部分，不承载信息，不拦截点击。 */
.cl-hero::before {
  content: '';
  position: absolute;
  z-index: -1;
  top: -74px;
  right: -62px;
  width: 204px;
  height: 204px;
  border-radius: var(--cl-radius-pill);
  background: radial-gradient(circle at 32% 28%, var(--cl-hero-orb-highlight) 0%, var(--cl-hero-orb-core) 34%, transparent 68%);
  box-shadow: inset -16px -22px 42px var(--cl-hero-orb-shadow);
  pointer-events: none;
}

.cl-hero::after {
  content: '';
  position: absolute;
  z-index: -1;
  top: 19px;
  right: 24px;
  width: 88px;
  height: 88px;
  border: 1px solid var(--cl-hero-ring);
  border-radius: var(--cl-radius-pill);
  pointer-events: none;
}

.cl-hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--cl-space-3);
}

.cl-hero-heading {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.cl-hero-caption {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: 0.025em;
  color: var(--cl-text-on-material);
}

.cl-hero-kicker {
  font-size: 10px;
  line-height: 12px;
  font-weight: var(--cl-weight-semibold);
  letter-spacing: 0.16em;
  color: var(--cl-text-on-material-2);
}

.cl-hero-status {
  display: inline-flex;
  align-items: center;
  flex: none;
  min-height: 28px;
  padding-inline: var(--cl-space-3);
  border: 1px solid var(--cl-hero-status-border);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-hero-status-bg);
  box-shadow: inset 0 1px 0 var(--cl-hero-chip-highlight);
  color: var(--cl-hero-income);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  font-weight: var(--cl-weight-semibold);
  white-space: nowrap;
}

.cl-hero[data-tone='negative'] .cl-hero-status {
  border-color: var(--cl-hero-status-negative-border);
  background: var(--cl-hero-status-negative-bg);
  color: var(--cl-hero-negative);
}

.cl-hero[data-tone='zero'] .cl-hero-status {
  color: var(--cl-text-on-material-2);
}

.cl-hero-amount {
  display: flex;
  align-items: baseline;
  gap: 0.13em;
  min-width: 0;
  max-width: 100%;
  margin: var(--cl-space-2) 0 0;
  font-family: var(--cl-font-display);
  font-size: var(--cl-fs-balance);
  line-height: var(--cl-lh-money-xl);
  letter-spacing: -0.055em;
  font-weight: var(--cl-weight-bold);
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
  color: var(--cl-text-on-material);
  white-space: nowrap;
}

.cl-hero-amount--long {
  font-size: var(--cl-fs-balance-long);
  letter-spacing: -0.045em;
}

.cl-hero-amount--xlong {
  font-size: var(--cl-fs-balance-xlong);
  letter-spacing: -0.035em;
}

.cl-hero-sign {
  margin-inline-end: -0.05em;
  font-weight: var(--cl-weight-semibold);
}

.cl-hero-currency {
  flex: none;
  font-size: 0.48em;
  line-height: 1;
  font-weight: var(--cl-weight-semibold);
  letter-spacing: -0.01em;
  color: var(--cl-text-on-material-2);
}

.cl-hero-digits {
  min-width: 0;
}

.cl-hero-refund {
  margin: 6px 0 0;
  max-width: 100%;
  color: var(--cl-text-on-material-2);
  font-size: var(--cl-fs-caption);
  line-height: 1.55;
  font-variant-numeric: var(--cl-num-variant);
  overflow-wrap: anywhere;
}

.cl-hero-chips {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0;
  margin: var(--cl-space-3) 0 0;
  padding: var(--cl-space-2);
  border: 1px solid var(--cl-hero-chip-border);
  border-radius: var(--cl-radius-md);
  background: var(--cl-hero-chip-bg);
  box-shadow: inset 0 1px 0 var(--cl-hero-chip-highlight);
}

.cl-hero-chip {
  display: grid;
  gap: var(--cl-space-1);
  min-width: 0;
  padding: 3px var(--cl-space-3) 3px var(--cl-space-4);
}

.cl-hero-chip + .cl-hero-chip {
  border-inline-start: 1px solid var(--cl-hero-chip-border);
}

.cl-hero-chip dt {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--cl-text-on-material-2);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  font-weight: var(--cl-weight-medium);
  white-space: nowrap;
}

.cl-hero-chip-mark {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 18px;
  height: 18px;
  border: 1px solid var(--cl-hero-chip-border);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-hero-chip-bg);
  box-shadow: inset 0 1px 0 var(--cl-hero-chip-highlight);
  font-size: var(--cl-fs-caption);
  line-height: 1;
  font-weight: var(--cl-weight-bold);
}

.cl-hero-chip--income .cl-hero-chip-mark {
  color: var(--cl-hero-income);
}

.cl-hero-chip--expense .cl-hero-chip-mark {
  color: var(--cl-hero-expense);
}

.cl-hero-chip dd {
  min-width: 0;
  margin: 0;
  color: var(--cl-text-on-material);
  font-size: clamp(16px, 4.4vw, 18px);
  line-height: var(--cl-lh-money-m);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: -0.02em;
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
  white-space: nowrap;
}

.cl-hero-chips--long .cl-hero-chip dd {
  font-size: clamp(12.5px, 3.4vw, 15px);
  letter-spacing: -0.035em;
}

.cl-hero-chips--xlong .cl-hero-chip dd {
  font-size: clamp(11px, 3vw, 13px);
  letter-spacing: -0.045em;
}

@media (max-width: 359px) {
  .cl-hero {
    padding: var(--cl-space-4);
  }
  .cl-hero-chip {
    padding: 3px var(--cl-space-2) 3px var(--cl-space-3);
  }
}
</style>
