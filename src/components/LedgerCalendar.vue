<script setup lang="ts">
import { useShortcut, reached, reduceMotion, slide, useDrag } from '../composables/useLedgerGestures'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, ChevronDown } from '@lucide/vue'
import { calendarGrid, dayAmount, offsetDay, type dailyLedger } from '../domain/calendar'
import { useLedgerSession } from '../composables/useLedgerSession'
import { shiftMonthKey } from '../domain/date'
import { formatFen } from '../domain/money'

const props = defineProps<{ month: string; days: ReturnType<typeof dailyLedger>; today: string }>()
const selected = defineModel<string>({ required: true })
const emit = defineEmits<{ month: [value: string] }>()
const { state, origins, expanded, hidden } = useLedgerSession()
const week = computed(() => calendarGrid(props.month, state(props.month).anchor || props.today, false))
const full = computed(() => calendarGrid(props.month, state(props.month).anchor || props.today, true))
const progress = ref<number | null>(null)
const grid = computed(() => expanded.value || progress.value !== null ? full.value : week.value)
const gestures = useShortcut('calendar')
const start = useDrag()
const cells = ref<HTMLElement>()
const stride = ref(47)
const extra = computed(() => (full.value.length / 7 - 1) * stride.value)
const offset = computed(() => full.value.indexOf(week.value[0]) / 7 * stride.value)
let frame = 0
function stop() {
  cancelAnimationFrame(frame)
  progress.value = null
}
watch([() => props.month, gestures], stop)
onBeforeUnmount(stop)

function measure() {
  const row = cells.value?.firstElementChild?.getBoundingClientRect().height
  if (row) stride.value = row + 3
}
function settle(open: boolean) {
  cancelAnimationFrame(frame)
  const from = progress.value ?? Number(expanded.value)
  expanded.value = open
  const to = Number(open)
  if (reduceMotion() || from === to || !cells.value?.offsetHeight) return stop()
  const begin = performance.now()
  progress.value = from
  function tick(now: number) {
    const t = Math.min(1, Math.max(0, (now - begin) / 290))
    if (t === 1) return stop()
    progress.value = to + (from - to) * (1 - t) ** 3
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}
function toggle() {
  measure()
  settle(!expanded.value)
}
function vertical(event: PointerEvent) {
  if (!gestures.value) return
  measure()
  const sign = expanded.value ? -1 : 1
  let origin: number | undefined
  start(event, {
    axis: 'y',
    draw(y) {
      cancelAnimationFrame(frame)
      origin ??= progress.value ?? Number(expanded.value)
      progress.value = Math.min(1, Math.max(0, origin + y / extra.value))
    },
    end(y, speed, cancelled) {
      settle(!cancelled && reached(sign * y, sign * speed, 32) ? sign > 0 : expanded.value)
    },
  })
}
function horizontal(event: PointerEvent) {
  if (!gestures.value || progress.value !== null || document.querySelector('input:focus, textarea:focus')) return
  const motion = slide(event.currentTarget as HTMLElement, 'x', 74)
  start(event, {
    axis: 'x',
    draw: motion.draw,
    end(x, speed, cancelled) {
      motion.reset()
      if (!cancelled && reached(Math.abs(x), Math.sign(x) * speed, 42)) move(x < 0 ? 1 : -1)
    },
  })
}
const period = computed(() => expanded.value ? '月' : '周')

function visit(month: string, anchor: string, date = '') {
  state(month).anchor = anchor
  if (month === props.month) selected.value = date
  else state(month).selectedDate = date
  emit('month', month)
}

function move(delta: number) {
  if (expanded.value) {
    emit('month', shiftMonthKey(props.month, delta))
    return
  }
  const first = grid.value[0]
  origins.set(first, props.month)
  const next = offsetDay(first, 7 * delta)
  const middle = offsetDay(next, 3)
  const month = origins.get(next) ?? middle.slice(0, 7)
  visit(month, next.startsWith(month) ? next : month + '-01')
}
function choose(date: string) {
  visit(date.slice(0, 7), date, selected.value === date ? '' : date)
}
function label(date: string) {
  if (hidden.value) return date + ' 金额已隐藏'
  const d = props.days.get(date)
  if (!date.startsWith(props.month)) return '切换至 ' + date
  return date + ' 支出 ' + formatFen(d?.gross ?? 0) + ' 元'
    + (d?.income ? ' 收入 ' + formatFen(d.income) : '')
    + (d?.refunded ? ' 退款 ' + formatFen(d.refunded) : '')
}
</script>
<template>
  <section class="calendar" :class="{ quick: gestures }" aria-label="收支日历">
    <div class="grid weekdays" @pointerdown="vertical">
      <span v-for="w in '一二三四五六日'" :key="w">{{ w }}</span>
    </div>
    <div class="clip" :style="progress === null ? {} : { height: stride - 3 + extra * progress + 'px' }">
      <div ref="cells" class="grid dates" @pointerdown="horizontal"
        :style="progress === null ? {} : { translate: '0 ' + offset * (progress - 1) + 'px' }">
      <button v-for="date in grid" :inert="progress !== null && !week.includes(date)" :key="date" type="button" :data-date="date"
        :aria-current="date === today ? 'date' : undefined" :aria-pressed="selected === date"
        :aria-label="label(date)" :class="{ outside: !date.startsWith(month) }"
        :style="{ '--heat': hidden ? '0%' : (days.get(date)?.heat ?? 0) * 7 + '%' }" @click="choose(date)">
        {{ Number(date.slice(-2)) }}
        <i v-if="!hidden && days.get(date)?.income" aria-hidden="true" />
        <b v-if="!hidden && days.get(date)?.refunded" aria-hidden="true">↩</b>
        <small>{{ hidden ? '···' : dayAmount(days.get(date)?.gross ?? 0) }}</small>
      </button>
    </div>
    </div>
    <div class="controls">
      <button type="button" :aria-label="'上一' + period" @click="move(-1)"><ChevronLeft :size="17" /></button>
      <button type="button" :aria-expanded="expanded" @pointerdown="vertical" @click="toggle">
        {{ expanded ? '收起月历' : '展开月历' }} <ChevronDown :size="15" />
      </button>
      <button v-if="!grid.includes(today) || !today.startsWith(month)" type="button"
        @click="visit(today.slice(0, 7), today)">今天</button>
      <button type="button" :aria-label="'下一' + period" @click="move(1)"><ChevronRight :size="17" /></button>
    </div>
  </section>
</template>
<style scoped>
.calendar { position: relative; margin-top: 8px; border-top: 1px solid var(--cl-hero-chip-border); }
.grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; row-gap: 3px; }
.weekdays { margin-bottom: 3px; }
.clip { overflow: clip; }
.quick .weekdays, .quick [aria-expanded] { touch-action: pinch-zoom; user-select: none; }
.quick .dates { touch-action: pan-y pinch-zoom; }
.grid span { line-height: 21px; font-size: .75rem; opacity: .8; }
button { color: inherit; min-height: 44px; }
.grid button {
  position: relative; margin-inline: 1px; padding: 2px 0; border-radius: 13px;
  background: color-mix(in srgb, currentColor var(--heat), transparent);
  font-size: 1rem; line-height: 1.2;
}
small { display: block; font-size: min(.75rem, 3vw); margin-top: 2px; overflow-wrap: anywhere; }
i, b { position: absolute; top: 4px; font-size: 10px; }
i { right: 4px; width: 5px; height: 5px; background: var(--cl-hero-income); border-radius: 50%; }
b { left: 2px; }
.outside { opacity: .55; }
[aria-current] { box-shadow: inset 0 0 0 1px currentColor; }
.grid [aria-pressed="true"] { background: #e0efff; color: #172b49; font-weight: 700; }
.controls { display: flex; align-items: center; font-size: .8125rem; }
.controls button { display: flex; justify-content: center; align-items: center; min-width: 44px; gap: 4px; }
.controls [aria-expanded] { flex: 1; }
[aria-expanded="true"] svg { transform: rotate(180deg); }
</style>
