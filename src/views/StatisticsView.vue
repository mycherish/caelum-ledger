<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { ledgerRepository } from '../repositories/ledger'
import StatisticsTrend from '../components/StatisticsTrend.vue'
import BottomSheet from '../components/BottomSheet.vue'
import { isLoanPrincipalEntry } from '../domain/loan-movement'
import { categoryTone, resolveCategoryIcon } from '../domain/category-icons'
import CategoryIcon from '../components/CategoryIcon.vue'
import { formatFen } from '../domain/money'
import { localDate, monthKey, monthLabel, shiftMonthKey } from '../domain/date'
import { dailyTotals, projectExpenses, rankCategoriesByExpense, summarize } from '../domain/statistics'
import { projectMatchKey } from '../domain/project'
import { signedBalanceFen } from './ledger-summary'
import { useLedgerSession, useMonthFields, usePagePosition } from '../composables/useLedgerSession'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import type { LedgerEntry, Category } from '../domain/types'
import { subscribeLedgerSync } from '../services/ledger-sync'

/* 月份与悬浮顶栏的月份胶囊共享；无壳时退回页面自己的 ref */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(monthKey(localDate()))
const rows = shallowRef<LedgerEntry[]>([])
const previousRows = shallowRef<LedgerEntry[]>([])
const categories = ref<Category[]>([])
const session = useLedgerSession()
const field = useMonthFields(session, month)
const projectQuery = field('projectQuery')
const loading = ref(true)
const error = ref(false)

const totals = computed(() => summarize(rows.value))
const ranking = computed(() => {
  const byId = new Map(categories.value.map((category) => [category.id, category]))
  return rankCategoriesByExpense(rows.value).map((item) => {
    const category = byId.get(item.id)
    const icon = resolveCategoryIcon(category?.icon)?.id
    return { ...item, name: category?.name ?? '其他', icon, tone: categoryTone(icon) }
  })
})
const scope = field('scope')
const allProjects = shallowRef<ReturnType<typeof projectExpenses>>()
const projectsLoading = ref(false)
const projectsError = ref(false)
const monthlyProjects = computed(() => projectExpenses(rows.value))
const projects = computed(() => (scope.value === 'month' ? monthlyProjects.value : allProjects.value))
const pageSize = 30
const projectLimit = field('projectLimit')
const detailLimit = ref(pageSize)
const indexedProjects = computed(
  () =>
    projects.value?.ranking.map((item) => ({
      ...item,
      searchKey: projectMatchKey(item.name),
    })) ?? [],
)
const projectMatches = computed(() => {
  const keyword = projectMatchKey(projectQuery.value)
  return keyword
    ? indexedProjects.value.filter((item) => item.searchKey.includes(keyword))
    : indexedProjects.value
})
const projectRanking = computed(() => projectMatches.value.slice(0, projectLimit.value))
watch([projectQuery, scope, month], (next, previous) => {
  if (next[2] !== previous[2]) return
  projectLimit.value = projectQuery.value.trim() ? pageSize : 5
})

function daysInMonth(key: string) {
  const [year, number] = key.split('-').map(Number)
  return new Date(year, number, 0).getDate()
}

const today = ref(localDate())
const days = computed(() =>
  month.value === monthKey(today.value) ? Number(today.value.slice(8)) : daysInMonth(month.value),
)
const trendIncome = field('trendIncome')
const daysTotals = computed(() => dailyTotals(rows.value, days.value, trendIncome.value))
const comparison = computed(() => {
  const previous = shiftMonthKey(month.value, -1)
  const currentMonth = month.value === monthKey(today.value)
  const cutoff = currentMonth ? Math.min(days.value, daysInMonth(previous)) : daysInMonth(previous)
  const current = rows.value.filter(
    (row) => Number(row.date.slice(8)) <= (currentMonth ? cutoff : days.value),
  )
  const prior = summarize(previousRows.value.filter((row) => Number(row.date.slice(8)) <= cutoff))
  const net = summarize(current).expense
  if (prior.expense <= 0 || net < 0) return ''
  if (net === prior.expense) return '支出与上期持平'
  const change = (net - prior.expense) / prior.expense
  return `${change < 0 ? '↓ 减少' : '↑ 增加'} ${(Math.abs(change) * 100).toFixed(1)}% · ${currentMonth ? '较上月同期' : '较上月'}`
})
const showCategories = field('showCategories')
const restorePosition = usePagePosition(session, 'statistics', month,
  () => JSON.stringify([projectQuery.value, scope.value, showCategories.value, trendIncome.value]))
const activeArc = ref<string>()
const arcTotal = computed(() => ranking.value.reduce((sum, item) => sum + Math.max(0, item.value), 0))
const arcs = computed(() => {
  const positive = ranking.value.filter((item) => item.value > 0)
  if (positive.length <= 5) return positive
  const tail = positive.slice(4)
  return [
    ...positive.slice(0, 4),
    {
      id: '',
      name: '其余分类',
      icon: undefined,
      tone: '#827b91',
      value: tail.reduce((sum, item) => sum + item.value, 0),
      percent: tail.reduce((sum, item) => sum + item.percent, 0),
    },
  ]
})
const activeSegment = computed(() => arcs.value.find((item) => item.id === activeArc.value))
const ring = computed(() => {
  let offset = 0
  return `conic-gradient(${arcs.value
    .map((item) => {
      const start = offset
      offset += item.percent
      return `${item.tone} ${start}% ${offset}%`
    })
    .join(', ')})`
})
function pickArc(event: MouseEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = event.clientX - bounds.left - bounds.width / 2
  const y = event.clientY - bounds.top - bounds.height / 2
  const angle = ((Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1) * 100
  let offset = 0
  const segment =
    event.detail && Math.hypot(x, y) > bounds.width * 0.38
      ? arcs.value.find((item) => (offset += item.percent) > angle)
      : undefined
  toggleArc(segment?.id)
}
function toggleArc(id?: string) {
  activeArc.value = id === activeArc.value ? undefined : id
}

const detail = shallowRef<{ title: string; rows?: LedgerEntry[] }>()
const formatSigned = (row: LedgerEntry) => `${row.type === 'expense' ? '−' : '+'}¥${formatFen(row.amount)}`
function openDetails(title: string, filter: (row: LedgerEntry) => boolean) {
  detailLimit.value = pageSize
  detail.value = {
    title,
    rows: rows.value
      .filter((row) => !isLoanPrincipalEntry(row) && filter(row))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '')),
  }
}
watch(month, () => {
  toggleArc()
  detail.value = undefined
})

let loadSequence = 0
let projectsSequence = 0
let loadedMonth: string | undefined
let refreshTimer: number | undefined

async function load() {
  const sequence = ++loadSequence
  const selected = month.value
  const previous = shiftMonthKey(selected, -1)
  today.value = localDate()
  loading.value = loadedMonth !== selected
  error.value = false
  try {
    const [entries, categoryRows] = await Promise.all([
      ledgerRepository.statisticsEntries(previous, selected),
      ledgerRepository.categories(),
    ])
    if (sequence !== loadSequence) return
    rows.value = entries.filter((row) => monthKey(row.date) === selected)
    previousRows.value = entries.filter((row) => monthKey(row.date) === previous)
    categories.value = categoryRows
    loadedMonth = selected
  } catch {
    if (sequence === loadSequence) error.value = true
  } finally {
    if (sequence === loadSequence) {
      loading.value = false
      if (!error.value && scope.value === 'all') await loadAllProjects()
      if (sequence === loadSequence && !error.value && !projectsLoading.value) await restorePosition()
    }
  }
}

async function loadAllProjects() {
  if (allProjects.value || projectsLoading.value) return
  const sequence = ++projectsSequence
  projectsLoading.value = true
  projectsError.value = false
  try {
    const entries = await ledgerRepository.statisticsEntries()
    if (sequence === projectsSequence) allProjects.value = projectExpenses(entries)
  } catch {
    if (sequence === projectsSequence) projectsError.value = true
  } finally {
    if (sequence === projectsSequence) {
      projectsLoading.value = false
      if (!loading.value && !error.value) await restorePosition()
    }
  }
}

function refresh() {
  // pageshow、visible 和账本通知可能连续到达，合并同一轮刷新。
  if (refreshTimer !== undefined) return
  refreshTimer = window.setTimeout(() => {
    refreshTimer = undefined
    void load()
    allProjects.value = undefined
    projectsSequence++
    projectsLoading.value = false
    if (scope.value === 'all') void loadAllProjects()
  }, 0)
}
watch(month, load)
watch(scope, (value) => {
  if (value === 'all') void loadAllProjects()
})

function shift(d: number) {
  if (headerMonth) {
    headerMonth.shift(d)
    return
  }
  month.value = shiftMonthKey(month.value, d)
}
let stopSync: (() => void) | undefined
function onVisible() {
  if (document.visibilityState === 'visible') refresh()
}
onMounted(() => {
  void load()
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') refresh()
  })
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', refresh)
})
onUnmounted(() => {
  stopSync?.()
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('pageshow', refresh)
  window.clearTimeout(refreshTimer)
  loadSequence++
  projectsSequence++
})
</script>

<template>
  <section class="heading-row statistics-head" :class="{ 'cl-visually-hidden': headerMonth }">
    <h1 class="cl-large-title">收支统计</h1>
    <template v-if="!headerMonth">
      <button type="button" class="month-switch" aria-label="上个月" @click="shift(-1)">‹</button>
      <strong class="month-label">{{ monthLabel(month) }}</strong>
      <button
        type="button"
        class="month-switch"
        aria-label="下个月"
        :disabled="month >= monthKey(today)"
        @click="shift(1)"
      >
        ›
      </button>
    </template>
  </section>
  <p v-if="loading" role="status">正在读取账本…</p>
  <div v-else-if="error" class="cl-inline-error" role="alert">
    暂时无法读取统计数据
    <button class="cl-button cl-button--ghost" type="button" @click="load">重试</button>
  </div>
  <template v-else>
    <button
      class="stats-overview"
      type="button"
      aria-haspopup="dialog"
      @click="detail = { title: '月度收支' }"
    >
      <span
        >{{ month === monthKey(today) ? '本月' : '所选月'
        }}{{ totals.expense < 0 ? '净退回' : '净支出' }} ›</span
      >
      <strong>¥{{ formatFen(Math.abs(totals.expense)) }}</strong>
      <small v-if="comparison">{{ comparison }}</small>
      <span class="summary-meta">
        <span
          >收入 <b>¥{{ formatFen(totals.income) }}</b></span
        >
        <span
          >结余 <b>{{ signedBalanceFen(totals.balance) }}</b></span
        >
      </span>
    </button>

    <section class="stats-panel">
      <div class="stats-head">
        <h2>收支趋势</h2>
        <div class="stats-segment" role="group" aria-label="趋势指标">
          <button type="button" :aria-pressed="!trendIncome" @click="trendIncome = false">支出</button>
          <button type="button" :aria-pressed="trendIncome" @click="trendIncome = true">收入</button>
        </div>
      </div>
      <StatisticsTrend
        :key="month"
        :values="daysTotals"
        :income="trendIncome"
        @details="
          (selected) =>
            openDetails(
              `${monthLabel(month)} ${selected}日`,
              (row) =>
                Number(row.date.slice(8)) === selected &&
                (trendIncome ? row.type === 'income' : row.type !== 'income'),
            )
        "
      />
    </section>

    <section class="stats-panel">
      <h2>支出构成</h2>
      <div v-if="arcTotal" class="composition">
        <button
          type="button"
          class="ring"
          :style="{ background: ring }"
          aria-label="支出构成，点击圆弧选择分类，点击中心清除选择"
          @click="pickArc"
        >
          <span
            ><small>{{ activeSegment?.name ?? '正净支出合计' }}</small
            ><strong>¥{{ formatFen(activeSegment?.value ?? arcTotal) }}</strong></span
          >
        </button>
        <div>
          <button
            v-for="item in arcs"
            :key="item.id"
            type="button"
            class="legend"
            :aria-pressed="activeArc === item.id"
            @click="toggleArc(item.id)"
          >
            <i :style="{ background: item.tone }" aria-hidden="true" /><span>{{ item.name }}</span
            ><b>{{ Math.round(item.percent) }}%</b>
          </button>
        </div>
      </div>
      <p v-else class="stats-hint">这个月没有可分配的净支出</p>
      <p v-if="ranking.some((item) => item.value < 0)" class="stats-hint">
        净退回计入结余，圆环占比仅统计正净支出。
      </p>
    </section>

    <section class="stats-panel">
      <div class="stats-head">
        <h2>分类排行</h2>
        <button
          v-if="ranking.length > 5"
          type="button"
          :aria-expanded="showCategories"
          @click="showCategories = !showCategories"
        >
          {{ showCategories ? '收起' : '全部 ›' }}
        </button>
      </div>
      <p v-if="!ranking.length" class="stats-hint">本月还没有支出记录</p>
      <button
        v-for="item in showCategories ? ranking : ranking.slice(0, 5)"
        :key="item.id"
        type="button"
        class="rank-row"
        aria-haspopup="dialog"
        @click="openDetails(item.name, (row) => row.type !== 'income' && row.categoryId === item.id)"
      >
        <span class="rank-category"
          ><CategoryIcon :icon="item.icon" /><strong>{{ item.name }}</strong></span
        >
        <span class="rank-value"
          >{{ item.value < 0 ? '净退回 ' : '' }}¥{{ formatFen(Math.abs(item.value)) }} ›</span
        >
        <span v-if="item.value > 0" class="progress-track" :aria-label="`占比 ${Math.round(item.percent)}%`">
          <span class="progress-fill" :style="{ width: `${item.percent}%`, background: item.tone }" />
        </span>
      </button>
    </section>

    <section class="stats-panel project-panel">
      <div class="stats-head">
        <h2>项目排行</h2>
        <div class="stats-segment" role="group" aria-label="项目范围">
          <button type="button" :aria-pressed="scope === 'month'" @click="scope = 'month'">所选月</button>
          <button type="button" :aria-pressed="scope === 'all'" @click="scope = 'all'">全部</button>
        </div>
      </div>
      <input v-model="projectQuery" type="search" placeholder="搜索项目" aria-label="搜索项目" />
      <p v-if="scope === 'all' && projectsLoading" class="stats-hint" role="status">正在汇总历史项目…</p>
      <p v-else-if="scope === 'all' && projectsError" class="stats-hint" role="alert">
        读取项目失败
        <button type="button" class="stats-more" @click="loadAllProjects">重试</button>
      </p>
      <p v-else-if="!projectRanking.length" class="stats-hint">
        {{ projectQuery.trim() ? '没有匹配的项目' : '还没有带项目的支出记录' }}
      </p>
      <div v-for="item in projectRanking" :key="item.name" class="stats-pair">
        <strong>{{ item.name }}</strong><span>{{ item.count }} 笔 · {{ signedBalanceFen(item.value) }}</span>
      </div>
      <button
        v-if="projectMatches.length > projectLimit"
        type="button"
        class="stats-more"
        @click="projectLimit += pageSize"
      >
        显示更多项目（{{ projectMatches.length - projectLimit }}）
      </button>
      <p v-if="projects?.withoutProjectCount" class="stats-hint">
        另有 {{ projects?.withoutProjectCount }} 笔支出未设项目。
      </p>
    </section>
  </template>
  <BottomSheet :open="Boolean(detail)" :title="detail?.title ?? ''" @close="detail = undefined">
    <template v-if="detail?.rows">
      <p v-if="!detail.rows.length" class="stats-hint">没有符合条件的流水</p>
      <div
        v-for="row in detail.rows.slice(0, detailLimit)"
        :key="`${row.type}:${row.id}`"
        class="stats-pair detail-row"
      >
        <span
          >{{
            row.project || row.note || categories.find((item) => item.id === row.categoryId)?.name || '其他'
          }}
          <small>{{ row.date }}{{ row.type === 'refund' ? ' · 退款' : '' }}</small>
        </span>
        <b>{{ formatSigned(row) }}</b>
      </div>
      <button
        v-if="detail.rows.length > detailLimit"
        type="button"
        class="stats-more"
        @click="detailLimit += pageSize"
      >
        显示更多流水（{{ detail.rows.length - detailLimit }}）
      </button>
    </template>
    <template v-else>
      <div class="stats-pair">
        <span>原支出</span><b>¥{{ formatFen(totals.gross) }}</b>
      </div>
      <div class="stats-pair">
        <span>到账退款</span><b>¥{{ formatFen(totals.refunded) }}</b>
      </div>
      <div class="stats-pair">
        <span>结余</span><b>{{ signedBalanceFen(totals.balance) }}</b>
      </div>
      <p class="stats-hint">退款按到账月份抵扣，借贷本金单独统计。</p>
    </template>
  </BottomSheet>
</template>

<style scoped>
.statistics-head {
  margin-bottom: var(--cl-space-4);
}
.stats-overview {
  display: grid;
  gap: 5px;
  align-content: center;
  width: 100%;
  min-height: 148px;
  padding: 16px 18px;
  text-align: start;
  border-radius: var(--cl-radius-lg);
  background: var(
    --cl-stats-surface,
    radial-gradient(ellipse at 92% 12%, #fdce9970, transparent 49%),
    linear-gradient(130deg, #143744, #2b6266)
  );
  color: var(--cl-stats-ink, #fff9f0);
  box-shadow: var(--cl-shadow-1);
}
.stats-overview > strong {
  font-size: clamp(27px, 8.7vw, 36px);
  line-height: 1.1;
  overflow-wrap: anywhere;
}
.summary-meta {
  display: flex;
  gap: 4px 14px;
  flex-wrap: wrap;
  font-size: var(--cl-fs-footnote);
  overflow-wrap: anywhere;
}
.stats-panel {
  display: grid;
  gap: 6px;
  margin-top: 12px;
  padding: 14px;
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
  min-width: 0;
}
.stats-panel h2 {
  margin: 0;
  font-size: var(--cl-fs-headline);
}
.stats-head,
.stats-pair {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.stats-head > button,
.stats-more {
  color: var(--cl-accent);
  font-size: var(--cl-fs-footnote);
  min-height: var(--cl-hit-min);
}
.stats-segment {
  display: flex;
  padding: 3px;
  background: var(--cl-fill-1);
  border-radius: 14px;
}
.stats-segment button {
  padding-inline: 9px;
  min-height: var(--cl-hit-min);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
}
.stats-segment button[aria-pressed='true'] {
  color: var(--cl-accent);
  background: var(--cl-surface);
  border-radius: 11px;
  box-shadow: var(--cl-shadow-1);
}
.composition {
  display: grid;
  grid-template-columns: minmax(0, 0.91fr) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.ring {
  width: 100%;
  max-width: 154px;
  aspect-ratio: 1;
  border-radius: 50%;
  display: grid;
  place-items: center;
  box-shadow: inset 0 2px 5px #0002;
}
.ring > span {
  width: 76%;
  height: 76%;
  border-radius: 50%;
  background: var(--cl-surface);
  display: grid;
  align-content: center;
  padding: 7px;
  overflow-wrap: anywhere;
}
.ring small,
.ring strong {
  font-size: var(--cl-fs-caption);
}
.legend {
  display: grid;
  width: 100%;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  gap: 5px;
  align-items: center;
  text-align: start;
  min-height: var(--cl-hit-min);
  padding: 3px;
  border-radius: 8px;
  font-size: var(--cl-fs-caption);
  overflow-wrap: anywhere;
}
.legend[aria-pressed='true'] {
  background: var(--cl-accent-soft);
}
.legend i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.rank-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 8px;
  align-items: center;
  text-align: start;
  min-height: 52px;
}
.rank-category {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;
}
.rank-value,
.stats-pair > span:last-child {
  font-size: var(--cl-fs-footnote);
  text-align: end;
}
.progress-track {
  grid-column: 1 / -1;
  height: 4px;
  background: var(--cl-fill-1);
  border-radius: 8px;
  overflow: hidden;
}
.progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
}
.project-panel input {
  min-height: var(--cl-hit-min);
  padding: 0 12px;
  background: var(--cl-fill-1);
  border-radius: 12px;
}
.stats-pair {
  min-height: 44px;
  padding-block: 6px;
  border-block-end: 1px solid var(--cl-line);
  overflow-wrap: anywhere;
}
.detail-row small {
  display: block;
  color: var(--cl-text-3);
}
.stats-hint {
  padding-block: 6px;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
}
@media (max-width: 359px) {
  .stats-panel {
    padding: 10px;
  }
  .rank-value {
    max-width: 121px;
    overflow-wrap: anywhere;
  }
}
</style>
