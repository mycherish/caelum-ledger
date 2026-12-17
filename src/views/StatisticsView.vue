<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ledgerRepository } from '../repositories/ledger'
import { formatFen } from '../domain/money'
import { localDate, monthKey, monthLabel, shiftMonthKey } from '../domain/date'
import { normalizeProjectName } from '../domain/project'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import type { Transaction, Category } from '../domain/types'

/* 月份与悬浮顶栏的月份胶囊共享；无壳时退回页面自己的 ref */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(monthKey(localDate()))
const rows = ref<Transaction[]>([])
const allRows = ref<Transaction[]>([])
const categories = ref<Category[]>([])
const projectQuery = ref('')

const expense = computed(() => rows.value.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0))
const income = computed(() => rows.value.filter(r => r.type === 'income').reduce((s, r) => s + r.amount, 0))
const ranking = computed(() => {
  const map = new Map<string, number>()
  rows.value.filter(r => r.type === 'expense').forEach(r => map.set(r.categoryId, (map.get(r.categoryId) ?? 0) + r.amount))
  return [...map].map(([id, value]) => ({ id, value, name: categories.value.find(c => c.id === id)?.name ?? '其他' }))
    .sort((a, b) => b.value - a.value)
})

/** 项目是跨月份维度：排行覆盖全部账单，金额只统计支出，避免与收入混在一起。 */
const projectRanking = computed(() => {
  const map = new Map<string, { name: string; value: number; count: number }>()
  for (const row of allRows.value) {
    if (row.type !== 'expense') continue
    const name = normalizeProjectName(row.project ?? '')
    if (!name) continue
    const item = map.get(name)
    if (item) { item.value += row.amount; item.count += 1 }
    else map.set(name, { name, value: row.amount, count: 1 })
  }
  const keyword = projectQuery.value.trim().toLocaleLowerCase()
  return [...map.values()]
    .filter(item => !keyword || item.name.toLocaleLowerCase().includes(keyword))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'zh-CN'))
})
const projectExpense = computed(() => allRows.value
  .filter(r => r.type === 'expense' && normalizeProjectName(r.project ?? ''))
  .reduce((sum, r) => sum + r.amount, 0))
const withoutProjectCount = computed(() => allRows.value.filter(r => r.type === 'expense' && !normalizeProjectName(r.project ?? '')).length)

async function load() {
  const [monthRows, everyRow, categoryRows] = await Promise.all([ledgerRepository.list(month.value), ledgerRepository.list(), ledgerRepository.categories()])
  rows.value = monthRows
  allRows.value = everyRow
  categories.value = categoryRows
}
watch(month, () => { void load() })
function shift(d: number) {
  if (headerMonth) { headerMonth.shift(d); return }
  month.value = shiftMonthKey(month.value, d)
}
onMounted(load)
</script>

<template>
  <section class="heading-row statistics-head">
    <div class="statistics-head-copy"><p class="cl-eyebrow">MONTHLY OVERVIEW</p><h1 class="cl-large-title">统计</h1></div>
    <template v-if="!headerMonth">
      <button class="month-switch" @click="shift(-1)">‹</button>
      <strong class="month-label">{{ monthLabel(month) }}</strong>
      <button class="month-switch" @click="shift(1)">›</button>
    </template>
  </section>
  <div class="stats-summary">
    <div class="stats-item"><span>总支出</span><strong>¥{{ formatFen(expense) }}</strong></div>
    <div class="stats-item"><span>总收入</span><strong>¥{{ formatFen(income) }}</strong></div>
    <div class="stats-item"><span>结余</span><strong>¥{{ formatFen(income - expense) }}</strong></div>
  </div>
  <section class="panel">
    <h2>支出分类</h2>
    <div v-if="!ranking.length" class="muted-empty">本月还没有支出记录</div>
    <div v-for="item in ranking" :key="item.id" class="rank-row">
      <div class="rank-title"><strong>{{ item.name }}</strong><span>¥{{ formatFen(item.value) }} · {{ expense ? Math.round(item.value / expense * 100) : 0 }}%</span></div>
      <div class="progress-track"><div class="progress-fill" :style="{ width: `${expense ? item.value / expense * 100 : 0}%` }"></div></div>
    </div>
  </section>
  <section class="panel project-panel">
    <div class="project-panel-head">
      <div><p class="cl-eyebrow">ALL TIME</p><h2>项目支出排行</h2></div>
      <span class="project-total">¥{{ formatFen(projectExpense) }}</span>
    </div>
    <label class="project-search">
      <span class="cl-visually-hidden">搜索项目</span>
      <input v-model="projectQuery" type="search" placeholder="搜索项目" aria-label="搜索项目" />
    </label>
    <div v-if="!projectRanking.length" class="muted-empty">{{ projectQuery.trim() ? '没有匹配的项目' : '还没有带项目的支出记录' }}</div>
    <div v-for="item in projectRanking" :key="item.name" class="rank-row project-row">
      <div class="rank-title"><strong>{{ item.name }}</strong><span>{{ item.count }} 笔 · ¥{{ formatFen(item.value) }}</span></div>
      <div class="progress-track"><div class="progress-fill" :style="{ width: `${projectExpense ? item.value / projectExpense * 100 : 0}%` }"></div></div>
    </div>
    <p v-if="withoutProjectCount" class="project-hint">另有 {{ withoutProjectCount }} 笔支出未设项目，不计入排行。</p>
  </section>
</template>

<style scoped>
/* 统计页覆盖旧 base 规则：统一圆角卡片、令牌色、13/15/17 字阶与固定列对齐。 */
.statistics-head { align-items: flex-end; margin-bottom: var(--cl-space-4); }
.statistics-head-copy { display: grid; gap: var(--cl-space-1); min-inline-size: 0; }
.stats-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0 0 var(--cl-space-4);
  padding: 0;
  overflow: hidden;
  border: var(--cl-hairline) solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
}
.stats-summary > .stats-item {
  min-inline-size: 0;
  margin: 0;
  padding: var(--cl-space-3);
  border: 0;
  border-radius: 0;
  background: transparent;
}
.stats-summary > .stats-item + .stats-item { border-inline-start: var(--cl-hairline) solid var(--cl-line); }
.stats-summary span {
  display: block;
  margin: 0 0 var(--cl-space-1);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
}
.stats-summary strong {
  display: block;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: -0.2px;
  white-space: nowrap;
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
}
.panel {
  display: grid;
  gap: var(--cl-space-4);
  margin: var(--cl-space-4) 0 0;
  padding: var(--cl-space-4);
  border: var(--cl-hairline) solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
}
.panel > h2 {
  margin: 0;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
  font-weight: var(--cl-weight-semibold);
}
.muted-empty {
  margin: 0;
  padding: var(--cl-space-2) 0;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}
.rank-row { display: grid; gap: var(--cl-space-2); margin: 0; }
.rank-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--cl-space-3);
  margin: 0;
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
}
.rank-title strong {
  min-inline-size: 0;
  overflow-wrap: anywhere;
  color: var(--cl-text-1);
  font-weight: var(--cl-weight-semibold);
}
.rank-title span {
  flex: none;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  white-space: nowrap;
  font-variant-numeric: var(--cl-num-variant);
}
.progress-track { block-size: 6px; overflow: hidden; border-radius: var(--cl-radius-pill); background: var(--cl-fill-1); }
.progress-fill { block-size: 100%; border-radius: inherit; background: var(--cl-accent); }

.project-panel { gap: var(--cl-space-3); }
.project-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--cl-space-3); }
.project-panel-head h2 { margin: 0; }
.project-panel-head .cl-eyebrow { margin: 0 0 2px; }
.project-total {
  flex: none;
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  white-space: nowrap;
}
.project-search { display: block; }
.project-search input {
  box-sizing: border-box;
  inline-size: 100%;
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-3);
  border: var(--cl-hairline) solid var(--cl-line-strong);
  border-radius: var(--cl-radius-md);
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
  font-size: var(--cl-fs-body);
}
.project-search input::placeholder { color: var(--cl-text-4); }
.project-search input:focus-visible { outline: 2px solid var(--cl-accent); outline-offset: 1px; }
.project-hint { margin: 0; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }

/* 320px：三列金额卡装不下完整金额，改成同一张卡里的三行 label/value，数字不截断。 */
@media (max-width: 359px) {
  .stats-summary { grid-template-columns: minmax(0, 1fr); }
  .stats-summary > .stats-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--cl-space-3);
    padding: var(--cl-space-3) var(--cl-space-4);
  }
  .stats-summary > .stats-item + .stats-item {
    border-inline-start: 0;
    border-block-start: var(--cl-hairline) solid var(--cl-line);
  }
  .stats-summary span { margin: 0; }
  .stats-summary strong { font-size: var(--cl-fs-headline); line-height: var(--cl-lh-headline); }
}
</style>
