<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { ledgerRepository } from '../repositories/ledger'
import CategoryIcon from '../components/CategoryIcon.vue'
import { formatFen } from '../domain/money'
import { localDate, monthKey, monthLabel, shiftMonthKey } from '../domain/date'
import { projectExpenses, rankCategoriesByExpense, summarize } from '../domain/statistics'
import { projectMatchKey } from '../domain/project'
import { signedBalanceFen } from './ledger-summary'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import type { LedgerEntry, Category } from '../domain/types'
import { subscribeLedgerSync } from '../services/ledger-sync'

/* 月份与悬浮顶栏的月份胶囊共享；无壳时退回页面自己的 ref */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(monthKey(localDate()))
const allRows = shallowRef<LedgerEntry[]>([])
const categories = ref<Category[]>([])
const projectQuery = ref('')
const loading = ref(true)
const error = ref(false)

// 同一次读取供月度统计与全周期排行使用，切月只重算月度部分。
const rows = computed(() => allRows.value.filter(item => monthKey(item.date) === month.value))
const totals = computed(() => summarize(rows.value))
const ranking = computed(() => {
  const byId = new Map(categories.value.map(category => [category.id, category]))
  return rankCategoriesByExpense(rows.value).map(item => {
    const category = byId.get(item.id)
    return { ...item, name: category?.name ?? '其他', icon: category?.icon }
  })
})
const projects = computed(() => projectExpenses(allRows.value))
const projectRanking = computed(() => {
  const keyword = projectMatchKey(projectQuery.value)
  return projects.value.ranking.filter(item => !keyword || projectMatchKey(item.name).includes(keyword))
})

async function load() {
  loading.value = true
  error.value = false
  try {
    const [entries, categoryRows] = await Promise.all([ledgerRepository.entries(), ledgerRepository.categories()])
    allRows.value = entries
    categories.value = categoryRows
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}
function shift(d: number) {
  if (headerMonth) { headerMonth.shift(d); return }
  month.value = shiftMonthKey(month.value, d)
}
let stopSync: (() => void) | undefined
function onVisible() {
  if (document.visibilityState === 'visible') void load()
}
onMounted(() => {
  void load()
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') void load()
  })
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', load)
})
onUnmounted(() => {
  stopSync?.()
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('pageshow', load)
})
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
  <p v-if="loading" role="status">正在读取账本…</p>
  <div v-else-if="error" class="cl-inline-error" role="alert">
    暂时无法读取统计数据
    <button class="cl-button cl-button--ghost" type="button" @click="load">重试</button>
  </div>
  <template v-else>
    <div class="stats-summary">
      <div class="stats-item">
        <span>{{ totals.expense < 0 ? '净退回' : totals.refunded ? '净支出' : '总支出' }}</span>
        <strong>¥{{ formatFen(Math.abs(totals.expense)) }}</strong>
      </div>
      <div class="stats-item"><span>总收入</span><strong>¥{{ formatFen(totals.income) }}</strong></div>
      <div class="stats-item"><span>结余</span><strong>{{ signedBalanceFen(totals.balance) }}</strong></div>
    </div>
    <p v-if="totals.refunded" class="project-hint cl-money">支出 ¥{{ formatFen(totals.gross) }} · 退款 ¥{{ formatFen(totals.refunded) }}，按到账月份抵扣</p>
    <section class="panel">
      <h2>支出分类</h2>
      <div v-if="!ranking.length" class="muted-empty">本月还没有支出记录</div>
      <div v-for="item in ranking" :key="item.id" class="rank-row">
        <div class="rank-title">
          <strong class="rank-category"><CategoryIcon :icon="item.icon" />{{ item.name }}</strong>
          <span v-if="item.value < 0">净退回 ¥{{ formatFen(-item.value) }}</span>
          <span v-else-if="item.value === 0">净支出 ¥0.00</span>
          <span v-else>¥{{ formatFen(item.value) }} · {{ Math.round(item.percent) }}%</span>
        </div>
        <div v-if="item.value > 0" class="progress-track"><div class="progress-fill" :style="{ width: `${item.percent}%` }"></div></div>
      </div>
      <p v-if="ranking.some(item => item.value < 0)" class="project-hint">净退回已计入结余，分类占比只计算净支出大于零的分类。</p>
    </section>
    <section class="panel project-panel">
      <div class="project-panel-head">
        <div><p class="cl-eyebrow">ALL TIME</p><h2>项目支出排行</h2></div>
        <span class="project-total">¥{{ formatFen(projects.total) }}</span>
      </div>
      <label class="project-search">
        <span class="cl-visually-hidden">搜索项目</span>
        <input v-model="projectQuery" type="search" placeholder="搜索项目" aria-label="搜索项目" />
      </label>
      <div v-if="!projectRanking.length" class="muted-empty">{{ projectQuery.trim() ? '没有匹配的项目' : '还没有带项目的支出记录' }}</div>
      <div v-for="item in projectRanking" :key="item.name" class="rank-row project-row">
        <div class="rank-title">
          <strong>{{ item.name }}</strong>
          <span>{{ item.count }} 笔 · ¥{{ formatFen(item.value) }}</span>
        </div>
        <div class="progress-track"><div class="progress-fill" :style="{ width: `${projects.total ? item.value / projects.total * 100 : 0}%` }"></div></div>
      </div>
      <p v-if="projects.withoutProjectCount" class="project-hint">另有 {{ projects.withoutProjectCount }} 笔支出未设项目，不计入排行。</p>
    </section>
  </template>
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
  overflow-wrap: anywhere;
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
.rank-category { display: flex; align-items: center; gap: var(--cl-space-2); }
.rank-title > span {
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
