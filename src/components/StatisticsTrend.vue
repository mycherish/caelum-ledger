<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { formatFen } from '../domain/money'

const props = defineProps<{ values: number[]; income: boolean }>()
const emit = defineEmits<{ details: [number] }>()
const selected = ref(0)
const day = computed(() => {
  if (selected.value) return Math.min(selected.value, props.values.length)
  for (let index = props.values.length - 1; index >= 0; index--) {
    if (props.values[index]) return index + 1
  }
  return props.values.length
})
const low = computed(() => Math.min(0, ...props.values))
const high = computed(() => Math.max(1, ...props.values))
const x = (i: number) => 12 + (i * 296) / Math.max(props.values.length - 1, 1)
const y = (value: number) => 9 + ((high.value - value) * 89) / (high.value - low.value)
const line = computed(() => props.values.map((value, i) => `${x(i)},${y(value)}`).join(' '))
const amount = computed(() => props.values[day.value - 1] ?? 0)

let frame = 0
let pointerX = 0
let chartBounds: DOMRect | undefined
function syncPointer() {
  frame = 0
  if (!chartBounds?.width) return
  const ratio = (((pointerX - chartBounds.left) / chartBounds.width) * 320 - 12) / 296
  selected.value = Math.max(
    1,
    Math.min(props.values.length, Math.round(ratio * (props.values.length - 1)) + 1),
  )
}
function pick(event: PointerEvent) {
  const chart = event.currentTarget as SVGSVGElement
  if (event.type === 'pointerdown') {
    if (!event.isPrimary) return
    chartBounds = chart.getBoundingClientRect()
    chart.setPointerCapture(event.pointerId)
  }
  if (!chart.hasPointerCapture(event.pointerId)) return
  pointerX = event.clientX
  if (!frame) frame = requestAnimationFrame(syncPointer)
}
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="trend-readout">
    <div>
      <p>{{ day }}日 · {{ income ? '收入' : amount < 0 ? '净退回' : '净支出' }}</p>
      <strong>¥{{ formatFen(Math.abs(amount)) }}</strong>
    </div>
    <button type="button" @click="emit('details', day)">当天流水 ›</button>
  </div>
  <svg viewBox="0 0 320 108" class="trend" aria-hidden="true" @pointerdown="pick" @pointermove="pick">
    <path :d="`M12 ${y(0)}H308`" stroke="var(--cl-line-strong)" />
    <polygon
      :points="`12,${y(0)} ${line} ${x(values.length - 1)},${y(0)}`"
      fill="currentColor"
      opacity=".12"
    />
    <polyline :points="line" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" />
    <path :d="`M${x(day - 1)} 2V105`" stroke="currentColor" opacity=".35" stroke-dasharray="3 3" />
    <circle :cx="x(day - 1)" :cy="y(amount)" r="4" fill="currentColor" />
  </svg>
  <label class="trend-slider">
    <span>1日</span>
    <input
      type="range"
      aria-label="选择趋势日期"
      min="1"
      :max="values.length"
      :value="day"
      @input="selected = Number(($event.target as HTMLInputElement).value)"
    />
    <span>{{ values.length }}日</span>
  </label>
</template>

<style scoped>
.trend-readout,
.trend-slider {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.trend-readout p,
.trend-slider {
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
}
.trend-readout button {
  min-height: var(--cl-hit-min);
  color: var(--cl-accent);
  font-size: var(--cl-fs-footnote);
}
.trend-readout strong {
  overflow-wrap: anywhere;
}
.trend {
  display: block;
  width: 100%;
  color: var(--cl-accent);
  touch-action: pan-y;
  cursor: crosshair;
}
.trend-slider input {
  flex: 1;
  min-width: 0;
  height: var(--cl-hit-min);
  accent-color: var(--cl-accent);
}
</style>
