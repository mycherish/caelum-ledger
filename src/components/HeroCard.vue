<script setup lang="ts">
import { useLedgerSession } from '../composables/useLedgerSession'
import { Eye, EyeOff } from '@lucide/vue'
import { computed, ref } from 'vue'
import { formatFen } from '../domain/money'

/**
 * 本月主卡（HeroCard）：支出为主，收入和结余为辅。
 * 午夜蓝渐变 + 局部光晕 + 细内高光；普通材质，不使用 backdrop-filter。
 * 业务口径不变：结余 = 收入 − 净支出，退款仍按到账月冲减支出。
 */
const { hidden } = useLedgerSession()
const expanded = ref(false)
const props = defineProps<{
  /** 本月净支出（分）；负数表示本月净退回 */
  expense: number
  refunded?: number
  /** 本月收入（分） */
  income: number
  /** 结余（分）= 收入 − 支出，可为负 */
  balance: number
}>()

const expenseDigits = computed(() => formatFen(Math.abs(props.expense)))
const balanceTone = computed(() =>
  props.balance < 0 ? 'negative' : props.balance === 0 ? 'zero' : 'positive',
)
const balanceStatus = computed(() => {
  if (balanceTone.value === 'negative') return '本月超支'
  if (balanceTone.value === 'zero') return '收支相抵'
  return '有结余'
})
const balanceAria = computed(
  () => `本月结余 ${props.balance < 0 ? '负 ' : ''}${formatFen(Math.abs(props.balance))} 元`,
)
const amountSize = computed(() => {
  const length = expenseDigits.value.length
  return length >= 13 ? 'xlong' : length >= 10 ? 'long' : 'normal'
})
const incomeText = computed(() => `¥${formatFen(props.income)}`)
const expenseLabel = computed(() => (props.expense < 0 ? '净退回' : props.refunded ? '净支出' : '支出'))
const expenseText = computed(() => `${props.expense < 0 ? '+' : ''}¥${formatFen(Math.abs(props.expense))}`)
const refundNote = computed(() =>
  props.refunded
    ? `原支出 ¥${formatFen(props.expense + props.refunded)} · 退款 ¥${formatFen(props.refunded)}`
    : '',
)
</script>

<template>
  <section class="cl-hero" :data-tone="hidden ? undefined : balanceTone" aria-labelledby="cl-hero-caption">
    <button class="cl-hero-toggle" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
      <span id="cl-hero-caption" class="cl-hero-caption">本月{{ hidden ? '支出' : expenseLabel }}</span>
      <svg
        aria-hidden="true"
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
      >
        <path d="m6 4 4 4-4 4" />
      </svg>
      <span class="cl-visually-hidden">收支详情</span>
    </button>

    <button class="privacy-toggle" type="button" :aria-label="hidden ? '显示金额' : '隐藏金额'"
      :aria-pressed="hidden" @click="hidden = !hidden">
      <component :is="hidden ? EyeOff : Eye" :size="18" aria-hidden="true" />
    </button>
    <p v-if="hidden" class="cl-hero-amount cl-money" aria-label="金额已隐藏">••••</p>
    <p v-else class="cl-hero-amount cl-money" :class="`cl-hero-amount--${amountSize}`" :aria-label="expenseLabel + expenseText">
      <span v-if="expense < 0" class="cl-hero-sign" aria-hidden="true">+</span>
      <span class="cl-hero-currency" aria-hidden="true">¥</span>
      <span class="cl-hero-digits" aria-hidden="true">{{ expenseDigits }}</span>
    </p>

    <dl class="cl-hero-chips">
      <div class="cl-hero-chip cl-hero-chip--income">
        <dt><span class="cl-hero-chip-mark" aria-hidden="true">+</span><span>收入</span></dt>
        <dd class="cl-money">{{ hidden ? '••••' : incomeText }}</dd>
      </div>
      <div class="cl-hero-chip" :aria-label="hidden ? undefined : balanceAria">
        <dt>结余</dt>
        <dd v-if="hidden">••••</dd>
        <dd v-else class="cl-money">{{ balance < 0 ? '−' : '' }}¥{{ formatFen(Math.abs(balance)) }}</dd>
      </div>
    </dl>
    <div v-show="expanded" class="cl-hero-details">
      <p v-if="hidden">金额已隐藏</p>
      <p v-else>{{ balanceStatus }}</p>
      <p v-if="!hidden && refunded" class="cl-hero-refund cl-money">{{ refundNote }}</p>
      <slot />
    </div>
    <slot name="calendar" />
  </section>
</template>

<style scoped>
.cl-hero {
  position: relative;
  min-height: var(--cl-hero-min-height);
  padding: 10px 9px 0;
  border-radius: var(--cl-radius-lg);
  border: 1px solid var(--cl-hero-border);
  background:
    var(--cl-ledger-art, url('../assets/ledger-moon.svg')) right top / auto 102px no-repeat,
    var(--cl-hero-surface);
  box-shadow: var(--cl-shadow-2);
  color: var(--cl-text-on-material);
  font-variant-numeric: var(--cl-num-variant);
}
.cl-hero-toggle {
  display: flex;
  align-items: center;
  gap: var(--cl-space-1);
  font-size: var(--cl-fs-footnote);
  color: var(--cl-text-on-material);
}
.cl-hero-toggle::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--cl-radius-lg);
}
.cl-hero-toggle[aria-expanded='true'] svg {
  transform: rotate(90deg);
}
.cl-hero-amount {
  min-width: 0;
  margin: 0;
  font: var(--cl-weight-bold) clamp(30px, 8.8vw, 36px)/1.16 var(--cl-font-display);
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
}
.cl-hero-amount--long {
  font-size: clamp(23px, 7vw, 31px);
}
.cl-hero-amount--xlong {
  font-size: clamp(17px, 5vw, 24px);
}
.cl-hero-currency {
  font-size: 0.72em;
  margin-right: 2px;
}
.cl-hero-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--cl-space-1) var(--cl-space-4);
  margin: 3px 0 0;
}
.cl-hero-chip,
.cl-hero-chip dt {
  display: flex;
  align-items: center;
  gap: var(--cl-space-1);
  font-size: var(--cl-fs-caption);
}
.cl-hero-chip dd {
  margin: 0;
  font-size: 14px;
  font-weight: var(--cl-weight-semibold);
}
.cl-hero-chip-mark {
  width: 16px;
  height: 16px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--cl-hero-chip-bg);
  color: var(--cl-hero-income);
}
.cl-hero-chip--expense .cl-hero-chip-mark {
  color: var(--cl-hero-expense);
}
.cl-hero-details {
  margin-top: var(--cl-space-4);
  padding-top: var(--cl-space-3);
  border-top: 1px solid var(--cl-hero-chip-border);
  font-size: var(--cl-fs-footnote);
  line-height: 1.65;
  overflow-wrap: anywhere;
}
@media (max-width: 359px) {
  .cl-hero {
    padding-block: 12px;
  }
  .cl-hero-chip-mark {
    display: none;
  }
  .cl-hero-chips {
    column-gap: var(--cl-space-2);
  }
  .cl-hero-chip dd {
    font-size: 13px;
  }
}
.cl-hero > :is(button, p, dl, .cl-hero-details) { padding-inline: 6px; }
.cl-hero-chip { flex-wrap: wrap; min-width: 0; overflow-wrap: anywhere; }
.privacy-toggle {
  position: absolute;
  top: 0;
  left: 102px;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  display: grid;
  place-items: center;
  color: inherit;
}
</style>
