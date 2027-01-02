<script setup lang="ts">
import { computed } from 'vue'
import { currentMonthKey, monthLabel, shiftMonthKey } from '../domain/date'

const props = withDefaults(
  defineProps<{
    /** 当前展示的月份，'YYYY-MM' */
    modelValue: string
    /** 真实的本月，默认取系统日期；暴露成 prop 只为可测 */
    current?: string
  }>(),
  { current: () => currentMonthKey() },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  /** 点击中间月份标签：回到本月 */
  current: []
}>()

const label = computed(() => monthLabel(props.modelValue))
const isCurrent = computed(() => props.modelValue === props.current)
const labelAria = computed(() =>
  isCurrent.value ? `${label.value}，当前月` : `${label.value}，非当前月，回到本月`,
)

function shift(delta: number) {
  const next = shiftMonthKey(props.modelValue, delta)
  if (next !== props.modelValue) emit('update:modelValue', next)
}

function onLabelClick() {
  if (!isCurrent.value) emit('current')
}
</script>

<template>
  <div
    class="cl-month-pill"
    :class="{ 'cl-month-pill--off': !isCurrent }"
    role="group"
    aria-label="月份切换"
  >
    <button class="cl-month-arrow" type="button" aria-label="上个月" @click="shift(-1)">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" /></svg>
    </button>

    <button
      class="cl-month-label"
      :data-short="modelValue.slice(2).replace('-', '/')"
      type="button"
      :aria-label="labelAria"
      aria-live="polite"
      :aria-disabled="isCurrent ? 'true' : undefined"
      @click="onLabelClick"
    >
      <span>{{ label }}</span>
      <span v-if="!isCurrent" class="cl-month-dot" aria-hidden="true" />
    </button>

    <button class="cl-month-arrow" type="button" aria-label="下个月" @click="shift(1)">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" /></svg>
    </button>
  </div>
</template>

<style scoped>
.cl-month-pill {
  display: inline-flex;
  align-items: center;
  height: var(--cl-nav-height);
  padding-inline: 0;
  border: 1px solid var(--cl-surface-outline);
  border-radius: var(--cl-radius-pill);
  background: linear-gradient(180deg, var(--cl-surface) 0%, var(--cl-surface-2) 100%);
  box-shadow: var(--cl-shadow-control);
  pointer-events: auto;
}

/* 非当前月：换成冰川青柔光面，提示正在看别的月份。 */
.cl-month-pill--off {
  border-color: var(--cl-accent-soft-border);
  background: linear-gradient(180deg, var(--cl-accent-soft) 0%, var(--cl-surface) 100%);
}

.cl-month-arrow {
  display: grid;
  place-items: center;
  width: var(--cl-hit-min);
  height: var(--cl-hit-min);
  border-radius: var(--cl-radius-pill);
  color: var(--cl-text-2);
  transition:
    background-color var(--cl-dur-press) var(--cl-ease-press),
    color var(--cl-dur-press) var(--cl-ease-press),
    transform var(--cl-dur-press) var(--cl-ease-press);
}

.cl-month-arrow:active {
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
  transform: scale(var(--cl-press-scale));
}

.cl-month-arrow:focus-visible,
.cl-month-label:focus-visible {
  outline-offset: -3px;
}

.cl-month-label {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--cl-hit-min);
  padding-inline: 2px;
  border-radius: var(--cl-radius-pill);
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  white-space: nowrap;
  transition: background-color var(--cl-dur-press) var(--cl-ease-press);
}

.cl-month-label:active {
  background: var(--cl-fill-1);
}

.cl-month-dot {
  position: absolute;
  top: 50%;
  right: 0;
  width: var(--cl-space-1);
  height: var(--cl-space-1);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-accent);
  transform: translateY(-50%);
}
</style>
