<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DayGroup from '../components/DayGroup.vue'
import HeroCard from '../components/HeroCard.vue'
import CategoryIcon from '../components/CategoryIcon.vue'
import TransactionRow from '../components/TransactionRow.vue'
import { Search, SlidersHorizontal, X } from '@lucide/vue'
import { useLedgerSession, useMonthFields, usePagePosition } from '../composables/useLedgerSession'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import LedgerCalendar from '../components/LedgerCalendar.vue'
import { dailyLedger } from '../domain/calendar'
import { localDate, currentMonthKey } from '../domain/date'
import { ledgerRepository } from '../repositories/ledger'
import type { Category, LedgerEntry } from '../domain/types'
import { summarize } from '../domain/statistics'
import { groupTransactionsByDay } from './ledger-summary'
import { filterLedgerTransactions } from './ledger-filter'
import { subscribeLedgerSync } from '../services/ledger-sync'
import LoanSummaryCard from '../components/LoanSummaryCard.vue'
import { RECORD_GESTURE_CONTEXT, type RecordGestureContext } from '../composables/useRecordGesture'

const route = useRoute()
const router = useRouter()
const session = useLedgerSession()
const { hidden } = session
/* App 的手势板捕获真实 click 同步 showModal+focus；独立挂载/测试无此 provider 时退回路由。 */
const recordGesture = inject<RecordGestureContext | null>(RECORD_GESTURE_CONTEXT, null)

/* 月份与悬浮顶栏的月份胶囊共享（壳通过 provide 注入） */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(currentMonthKey())

const field = useMonthFields(session, month)
const rows = ref<LedgerEntry[]>([])
const categories = ref<Category[]>([])
const totals = computed(() => summarize(rows.value))
const totalCount = ref(0)
const loading = ref(true)
const error = ref('')
const saved = ref(false)
const query = field('query')
const searchOpen = field('searchOpen')
const searchInput = ref<HTMLInputElement | null>(null)
const searchTrigger = ref<HTMLButtonElement | null>(null)

function toggleSearch() {
  searchOpen.value = !searchOpen.value
  if (searchOpen.value) {
    void nextTick(() => searchInput.value?.focus())
  } else {
    query.value = ''
    searchTrigger.value?.focus()
  }
}

const categoryFilter = field('categoryFilter')
const filteredEmpty = ref<HTMLElement | null>(null)
let savedTimer: number | undefined
/* 请求序号：快速连点月份时只落最后一次结果（06 §2.4） */
let requestSeq = 0

/** 分类筛选按支出/收入分组，避免「其他」同名选项无法区分；保留停用分类以筛选历史账单。 */
const categoryGroups = computed(() => {
  const sorted = [...categories.value].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'zh-CN'))
  return [
    { type: 'expense', label: '支出', items: sorted.filter((item) => item.type === 'expense') },
    { type: 'income', label: '收入', items: sorted.filter((item) => item.type === 'income') },
  ].filter((group) => group.items.length)
})
const selectedDate = field('selectedDate')
const restorePosition = usePagePosition(session, 'ledger', month,
  () => JSON.stringify([selectedDate.value, query.value, categoryFilter.value, searchOpen.value]))
const today = ref(localDate())
const days = computed(() => dailyLedger(rows.value))
const filteredRows = computed(() => {
  const source = selectedDate.value ? days.value.get(selectedDate.value)?.items ?? [] : rows.value
  return filterLedgerTransactions(source, query.value, categoryFilter.value)
})
const grouped = computed(() => groupTransactionsByDay(filteredRows.value, today.value))
const isFiltering = computed(() => Boolean(selectedDate.value || query.value.trim() || categoryFilter.value))
const isCurrentMonth = computed(() => month.value === (headerMonth?.current.value ?? currentMonthKey()))
/* 当前月只是全部记录的一部分时给出可发现性提示：历史记录没有丢，只在上方月份胶囊后面。 */
const otherMonthCount = computed(() => Math.max(0, totalCount.value - rows.value.length))

/* ── 自定义分类下拉：不依赖原生 select 外观，触屏与键盘共用同一份分组数据 ── */
const categoryMenuRoot = ref<HTMLElement | null>(null)
const categoryTrigger = ref<HTMLButtonElement | null>(null)
const categoryMenuOpen = ref(false)
const categoryMenuUp = ref(false)
const categoryMenuMaxHeight = ref(360)
const activeCategoryIndex = ref(-1)
const categoryOptions = computed(() => [
  { id: '', label: '全部分类' },
  ...categoryGroups.value.flatMap((group) => group.items.map((item) => ({ id: item.id, label: item.name }))),
])
const selectedCategoryLabel = computed(() => categoryOptions.value.find((item) => item.id === categoryFilter.value)?.label ?? '全部分类')
const activeCategoryOptionId = computed(() => {
  const option = categoryOptions.value[activeCategoryIndex.value]
  return categoryMenuOpen.value && option ? categoryOptionId(option.id) : undefined
})

function categoryOptionId(id: string): string { return `ledger-category-option-${id || 'all'}` }

/** 菜单绝对定位在触发按钮下方；下方放不下时向上翻，并限制最大值不超过 TabBar。 */
function positionCategoryMenu() {
  const trigger = categoryTrigger.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const topbarBottom = document.querySelector<HTMLElement>('.cl-topbar')?.getBoundingClientRect().bottom ?? 0
  const tabbarTop = document.querySelector<HTMLElement>('.cl-tabbar')?.getBoundingClientRect().top ?? window.innerHeight
  const topEdge = topbarBottom + 8
  const bottomEdge = Math.min(window.innerHeight, tabbarTop) - 8
  const below = Math.max(0, bottomEdge - rect.bottom - 8)
  const above = Math.max(0, rect.top - topEdge - 8)
  const openUp = below < 240 && above > below
  categoryMenuUp.value = openUp
  categoryMenuMaxHeight.value = Math.max(1, Math.min(360, openUp ? above : below))
}

function scrollActiveCategoryOption() {
  const id = activeCategoryOptionId.value
  if (!id) return
  document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' })
}

function openCategoryMenu() {
  if (categoryMenuOpen.value) return
  positionCategoryMenu()
  const selectedIndex = categoryOptions.value.findIndex((option) => option.id === categoryFilter.value)
  activeCategoryIndex.value = selectedIndex >= 0 ? selectedIndex : 0
  categoryMenuOpen.value = true
  void nextTick(scrollActiveCategoryOption)
}

function closeCategoryMenu(restoreFocus = false) {
  if (!categoryMenuOpen.value) return
  categoryMenuOpen.value = false
  activeCategoryIndex.value = -1
  if (restoreFocus) void nextTick(() => categoryTrigger.value?.focus())
}

function toggleCategoryMenu() {
  if (categoryMenuOpen.value) closeCategoryMenu()
  else openCategoryMenu()
}

function selectCategoryFilter(id: string) {
  categoryFilter.value = id
  closeCategoryMenu(true)
}

function moveActiveCategory(delta: number) {
  const count = categoryOptions.value.length
  if (!count) return
  activeCategoryIndex.value = (Math.max(0, activeCategoryIndex.value) + delta + count) % count
  void nextTick(scrollActiveCategoryOption)
}

function chooseActiveCategory() {
  const option = categoryOptions.value[activeCategoryIndex.value]
  if (option) selectCategoryFilter(option.id)
}

function onCategoryTriggerKeydown(event: KeyboardEvent) {
  const key = event.key
  if (key === 'Escape' && categoryMenuOpen.value) {
    event.preventDefault()
    closeCategoryMenu(true)
    return
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault()
    if (!categoryMenuOpen.value) openCategoryMenu()
    else moveActiveCategory(key === 'ArrowDown' ? 1 : -1)
    return
  }
  if (!categoryMenuOpen.value) return
  if (key === 'Home' || key === 'End') {
    event.preventDefault()
    activeCategoryIndex.value = key === 'Home' ? 0 : categoryOptions.value.length - 1
    void nextTick(scrollActiveCategoryOption)
    return
  }
  if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    chooseActiveCategory()
  }
}

function onCategoryMenuFocusOut(event: FocusEvent) {
  if (!categoryMenuOpen.value) return
  const next = event.relatedTarget
  if (next instanceof Node && categoryMenuRoot.value?.contains(next)) return
  closeCategoryMenu()
}

function onDocumentPointerDown(event: Event) {
  if (!categoryMenuOpen.value) return
  if (event.target instanceof Node && categoryMenuRoot.value?.contains(event.target)) return
  closeCategoryMenu()
}

function onPageScroll(event: Event) {
  if (!categoryMenuOpen.value) return
  if (event.target instanceof Node && categoryMenuRoot.value?.contains(event.target)) return
  closeCategoryMenu()
}

function onWindowResize() { closeCategoryMenu() }

/* 320 窄屏首屏被概览与筛选占满时，空结果的「清除筛选」会落在 TabBar 后面。
   只在从有结果变为零结果时滚入视野；配合 .cl-scroll 的 scroll-padding 完整露出。 */
watch(() => filteredRows.value.length, (length, previous) => {
  if (length !== 0 || previous <= 0 || rows.value.length === 0) return
  filteredEmpty.value?.scrollIntoView?.({ block: 'nearest' })
}, { flush: 'post' })
/* 空账本（整个库 0 笔）与「本月无记录」文案不同，口径见 06 §2.4 L2/L3 */
const isEmptyLedger = computed(() => totalCount.value === 0)

const findCategory = (id: string) => categories.value.find((item) => item.id === id)
const categoryName = (id: string) => findCategory(id)?.name ?? '其他'
const categoryIcon = (id: string) => findCategory(id)?.icon ?? 'ellipsis'

async function load() {
  const seq = ++requestSeq
  try {
    const [monthRows, categoryRows, count] = await Promise.all([
      ledgerRepository.entries(month.value),
      ledgerRepository.categories(),
      ledgerRepository.entryCount(),
    ])
    if (seq !== requestSeq) return
    rows.value = monthRows
    categories.value = categoryRows
    totalCount.value = count
    error.value = ''
    if (categoryFilter.value && !categoryRows.some(row => row.id === categoryFilter.value)) categoryFilter.value = ''
  } catch (loadError) {
    if (seq !== requestSeq) return
    console.error(loadError)
    error.value = '账本暂时读不出来'
  } finally {
    if (seq === requestSeq) {
      loading.value = false
      if (!error.value) {
        await restorePosition()
        if (seq === requestSeq && route.path === '/' && session.savedRow.value) {
          const id = session.savedRow.value
          session.savedRow.value = ''
          await locate(id)
        }
      }
    }
  }
}

watch(month, () => {
  closeCategoryMenu()
  rows.value = []
  void load()
})

const excluded = ref('')
const revealHint = ref(false)
watch([month, selectedDate, query, categoryFilter], () => {
  excluded.value = ''
  revealHint.value = false
})
watch(hidden, () => { revealHint.value = false })
function clearFilters() {
  selectedDate.value = ''
  categoryFilter.value = ''
  query.value = ''
}
async function locate(id: string) {
  await nextTick()
  const row = Array.from(session.scroll.value?.querySelectorAll<HTMLElement>('[data-row]') ?? [])
    .find(el => el.dataset.row === id)
  if (row) {
    row.scrollIntoView?.({ block: 'nearest' })
    row.querySelector('button')?.focus({ preventScroll: true })
    excluded.value = ''
  } else if (isFiltering.value) {
    excluded.value = id
  }
}
function revealSaved() {
  const id = excluded.value
  excluded.value = ''
  clearFilters()
  void locate(id)
}
function openEdit(id: string, refundId?: string) {
  if (hidden.value) {
    revealHint.value = true
    return
  }
  if (recordGesture?.open(refundId ? { editingId: id, refundId } : { editingId: id })) return
  void router.push({ path: '/record', query: { id, refundId } })
}
function goRecord() {
  if (recordGesture?.open({})) return
  void router.push('/record')
}
function backToCurrentMonth() { headerMonth?.reset() }
function retry() {
  loading.value = true
  error.value = ''
  void load()
}

/* 记账 Sheet 关闭（保存/删除后）回到账本时重新加载当前月，账本页常驻不再靠重新挂载刷新 */
watch(
  () => route.path,
  (to, from) => {
    if (!from.startsWith('/record') || to !== '/') return
    revealHint.value = false
    excluded.value = ''
    void load()
    if (route.query.saved === '1') showSavedToast()
  },
)

function showSavedToast() {
  saved.value = true
  void router.replace({ path: '/', query: {} })
  if (savedTimer) window.clearTimeout(savedTimer)
  savedTimer = window.setTimeout(() => { saved.value = false }, 1800)
}

let stopSync: (() => void) | undefined
let midnight: number
function syncDay() {
  today.value = localDate()
  const next = new Date()
  next.setHours(24, 0, 0, 0)
  window.clearTimeout(midnight)
  midnight = window.setTimeout(syncDay, Math.max(1, next.getTime() - Date.now()))
}
function onVisible() {
  syncDay()
  if (document.visibilityState === 'visible') void load()
}
onMounted(async () => {
  syncDay()
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  window.addEventListener('scroll', onPageScroll, true)
  window.addEventListener('resize', onWindowResize)
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') void load()
  })
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', load)
  await load()
  if (route.query.saved === '1') showSavedToast()
})
onUnmounted(() => {
  requestSeq++
  window.clearTimeout(midnight)
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  window.removeEventListener('scroll', onPageScroll, true)
  window.removeEventListener('resize', onWindowResize)
  if (savedTimer) window.clearTimeout(savedTimer)
  stopSync?.()
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('pageshow', load)
})
</script>

<template>
  <template v-if="loading">
    <div class="cl-skeleton cl-skeleton--hero" aria-busy="true" aria-label="账本载入中" />
    <div class="ledger-skeleton-list" aria-hidden="true">
      <span class="cl-skeleton cl-skeleton--row" />
      <span class="cl-skeleton cl-skeleton--row" />
      <span class="cl-skeleton cl-skeleton--row" />
    </div>
  </template>

  <template v-else-if="error">
    <div class="cl-inline-error" role="alert">
      <span>{{ error }}。数据仍在这台设备上，请不要清理浏览器数据。</span>
      <button class="cl-button cl-button--ghost" type="button" @click="retry">重试</button>
    </div>
  </template>

  <template v-else>
    <HeroCard :expense="totals.expense" :income="totals.income" :balance="totals.balance" :refunded="totals.refunded">
      <p v-if="otherMonthCount > 0" class="ledger-other-month-hint">
        其他月份还有 <strong>{{ otherMonthCount }}</strong> 笔，切换月份即可查看。
      </p>
      <template #calendar>
        <LedgerCalendar v-model="selectedDate" :month="month" :days="days" :today="today"
          @month="month = $event" />
      </template>
    </HeroCard>
    <button v-if="selectedDate" type="button" class="ledger-clear-category" @click="selectedDate = ''">
      {{ selectedDate }} · 查看全月
    </button>
    <LoanSummaryCard />
    <button v-if="(categoryFilter || query) && filteredRows.length" type="button"
      class="ledger-clear-category" @click="clearFilters">清除全部筛选</button>

    <div v-if="rows.length" class="ledger-section">
      <h2 class="ledger-section-title">{{ selectedDate ? '当日流水' : '本月流水' }}</h2>
      <span class="ledger-section-count">{{ isFiltering ? `${filteredRows.length} / ${rows.length}` : rows.length }} 笔</span>
      <button
        ref="searchTrigger" class="ledger-search-toggle" type="button"
        :aria-expanded="searchOpen" aria-controls="ledger-query" :aria-label="searchOpen ? '关闭搜索' : '搜索流水'"
        @click="toggleSearch"
      >
        <X v-if="searchOpen" :size="20" aria-hidden="true" />
        <Search v-else :size="20" aria-hidden="true" />
      </button>
      <div
        v-if="categoryGroups.length"
        ref="categoryMenuRoot"
        class="ledger-category-filter"
        @focusout="onCategoryMenuFocusOut"
      >
        <button
          ref="categoryTrigger"
          type="button"
          class="ledger-category-trigger"
          role="combobox"
          aria-haspopup="listbox"
          :aria-expanded="categoryMenuOpen"
          :aria-controls="categoryMenuOpen ? 'ledger-category-menu' : undefined"
          :aria-activedescendant="activeCategoryOptionId"
          @click="toggleCategoryMenu"
          @keydown="onCategoryTriggerKeydown"
        >
          <span class="cl-visually-hidden">按分类筛选：</span>
          <span class="cl-visually-hidden">{{ selectedCategoryLabel }}</span>
          <CategoryIcon v-if="categoryFilter" class="filter-icon" :icon="categoryIcon(categoryFilter)" />
          <SlidersHorizontal v-else :size="20" aria-hidden="true" />
        </button>

        <div
          v-if="categoryMenuOpen"
          id="ledger-category-menu"
          class="ledger-category-menu cl-glass-panel"
          :class="{ 'ledger-category-menu--up': categoryMenuUp }"
          :style="{ '--ledger-category-menu-max': categoryMenuMaxHeight + 'px' }"
          role="listbox"
          aria-label="分类筛选"
        >
          <button
            :id="categoryOptionId('')"
            type="button"
            role="option"
            tabindex="-1"
            class="ledger-category-option"
            :class="{
              'ledger-category-option--selected': categoryFilter === '',
              'ledger-category-option--active': activeCategoryOptionId === categoryOptionId(''),
            }"
            :aria-selected="categoryFilter === ''"
            @click="selectCategoryFilter('')"
          >
            <span class="ledger-category-option-label">全部分类</span>
            <svg v-if="categoryFilter === ''" class="ledger-category-check" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
          </button>

          <div
            v-for="group in categoryGroups"
            :key="group.type"
            class="ledger-category-group"
            role="group"
            :aria-label="group.label"
          >
            <span class="ledger-category-group-label" aria-hidden="true">{{ group.label }}</span>
            <button
              v-for="category in group.items"
              :id="categoryOptionId(category.id)"
              :key="category.id"
              type="button"
              role="option"
              tabindex="-1"
              class="ledger-category-option"
              :class="{
                'ledger-category-option--selected': categoryFilter === category.id,
                'ledger-category-option--active': activeCategoryOptionId === categoryOptionId(category.id),
              }"
              :aria-selected="categoryFilter === category.id"
              @click="selectCategoryFilter(category.id)"
            >
              <CategoryIcon class="filter-icon" :icon="category.icon" />
              <span class="ledger-category-option-label">{{ category.name }}</span>
              <svg v-if="categoryFilter === category.id" class="ledger-category-check" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="rows.length" v-show="searchOpen" id="ledger-query" class="ledger-search">
      <Search :size="17" aria-hidden="true" />
      <input
        ref="searchInput" v-model="query" type="search" placeholder="搜索项目或备注"
        aria-label="搜索项目或备注" @keydown.esc.prevent="toggleSearch"
      />
    </div>
    <button v-if="categoryFilter" class="ledger-clear-category" type="button" @click="categoryFilter = ''">
      {{ selectedCategoryLabel }} <X :size="16" aria-hidden="true" />
      <span class="cl-visually-hidden">清除分类筛选</span>
    </button>

    <DayGroup
      v-for="group in grouped"
      :key="group.date"
      :label="query || categoryFilter ? group.label + ' · 匹配小计' : group.label"
      :count="group.items.length"
      :total="group.expense"
      :has-refund="group.hasRefund"
    >
      <TransactionRow
        v-for="item in group.items"
        :key="`${item.type}:${item.id}`"
        :data-row="`${item.type}:${item.id}`"
        :data-day="item.date"
        :id="item.type === 'refund' ? item.transactionId : item.id"
        :refund-id="item.type === 'refund' ? item.id : undefined"
        :refund-summary="item.type === 'expense' ? item.refundSummary : undefined"
        :name="categoryName(item.categoryId)"
        :icon="categoryIcon(item.categoryId)"
        :note="item.type === 'refund' ? item.note || item.originalNote : item.note"
        :project="item.project"
        :time="item.time"
        :amount="item.amount"
        :type="item.type"
        :loan-principal="item.loanPrincipal"
        @edit="openEdit"
      />
    </DayGroup>

    <div v-if="!rows.length" class="cl-empty ledger-empty">
      <div class="cl-empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
             stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v13H7.5A2.5 2.5 0 0 1 5 17.5v-13Z" />
          <path d="M9 8.5h6M9 12.5h6" />
        </svg>
      </div>
      <p class="cl-empty-title">{{ isEmptyLedger ? '还没有账单' : '这个月还没有账单' }}</p>
      <p class="cl-empty-copy">{{ isEmptyLedger ? '记下第一笔收支，让生活更清晰。' : '换个月份看看，或者记下这一笔。' }}</p>
      <div class="cl-empty-actions">
        <button
          v-if="!isEmptyLedger && !isCurrentMonth"
          class="cl-button cl-button--ghost"
          type="button"
          @click="backToCurrentMonth"
        >回到本月</button>
        <button class="cl-button cl-button--primary" type="button" @click="goRecord">记一笔</button>
      </div>
    </div>
    <div v-else-if="!filteredRows.length" ref="filteredEmpty" class="cl-empty ledger-empty ledger-empty--filtered">
      <p class="cl-empty-title">没有匹配的账单</p>
      <p class="cl-empty-copy">换个关键词，或清除当前筛选。</p>
      <div class="cl-empty-actions">
        <button class="cl-button cl-button--ghost" type="button" @click="clearFilters">清除筛选</button>
      </div>
    </div>
  </template>

  <p v-if="excluded" class="ledger-toast cl-glass-toast" role="status">
    已保存，当前筛选未显示
    <button type="button" @click="revealSaved">定位</button>
    <button type="button" aria-label="关闭提示" @click="excluded = ''">×</button>
  </p>
  <p v-else-if="hidden && revealHint" class="ledger-toast cl-glass-toast" role="status">
    编辑前请先显示金额
    <button type="button" @click="hidden = false; revealHint = false">显示金额</button>
  </p>
  <p v-else-if="saved" class="ledger-toast cl-glass-toast" role="status">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    已保存
  </p>

  <!-- 记账 Modal 作为子路由渲染在这里（dialog 自带 top-layer，不占布局） -->
  <RouterView />
</template>

<style scoped>
.ledger-section {
  display: flex;
  align-items: center;
}
.ledger-section-title { font-size: 19px; font-weight: var(--cl-weight-semibold); }
.ledger-section-count {
  margin-inline: var(--cl-space-2) auto;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
}
.ledger-category-filter { position: relative; }
.ledger-category-trigger, .ledger-search-toggle, .ledger-clear-category {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  border-radius: var(--cl-radius-md);
  color: var(--cl-text-1);
}
.ledger-category-trigger[aria-expanded=true], .ledger-search-toggle[aria-expanded=true],
.ledger-clear-category {
  color: var(--cl-accent);
  background: var(--cl-accent-soft);
}
.ledger-clear-category {
  gap: var(--cl-space-2);
  padding-inline: var(--cl-space-3);
  font-size: var(--cl-fs-footnote);
  overflow-wrap: anywhere;
  max-width: 100%;
}
.ledger-search {
  display: flex;
  align-items: center;
  gap: var(--cl-space-2);
  margin-block: var(--cl-space-2);
  padding-inline: var(--cl-space-3);
  border-radius: var(--cl-radius-md);
  background: var(--cl-surface);
}
.ledger-search input {
  flex: 1;
  min-width: 0;
  min-height: var(--cl-input-height);
  padding: 0;
  border: 0;
  background: transparent;
  outline: none;
  -webkit-appearance: none;
  appearance: none;
  font-size: var(--cl-fs-body);
  color: var(--cl-text-1);
}
.ledger-search input::placeholder { color: var(--cl-text-3); opacity: 1; }
.ledger-search:focus-within { box-shadow: inset 0 0 0 1px var(--cl-accent); }

/* 分类选择面板：Liquid Glass 白名单；只在面板本体使用模糊。 */
.ledger-category-menu {
  position: absolute;
  z-index: var(--cl-z-nav);
  inset-block-start: calc(100% + var(--cl-space-2));
  inset-inline-end: 0;
  display: grid;
  gap: var(--cl-space-1);
  inline-size: min(252px, calc(100vw - 2 * var(--cl-page-gutter)));
  max-block-size: var(--ledger-category-menu-max, 360px);
  padding: var(--cl-space-2);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scroll-padding-block: var(--cl-space-2);
  border: var(--cl-hairline) solid var(--cl-glass-border);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-glass-bg);
  color: var(--cl-text-1);
  box-shadow: var(--cl-glass-shadow), inset 0 1px 0 var(--cl-glass-sheen);
}
.ledger-category-menu--up { inset-block-start: auto; inset-block-end: calc(100% + var(--cl-space-2)); }
.ledger-category-group {
  display: grid;
  gap: var(--cl-space-1);
  padding-block-start: var(--cl-space-2);
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}
.ledger-category-group-label {
  padding-inline: var(--cl-space-3);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: 0.04em;
}
.ledger-category-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-2);
  inline-size: 100%;
  min-block-size: var(--cl-hit-min);
  padding-inline: var(--cl-space-3);
  border-radius: var(--cl-radius-sm);
  color: var(--cl-text-2);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  text-align: start;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition:
    background-color var(--cl-dur-press) var(--cl-ease-press),
    color var(--cl-dur-press) var(--cl-ease-press);
}
.filter-icon { inline-size: var(--cl-space-6); block-size: var(--cl-space-6); font-size: var(--cl-fs-footnote); }
.ledger-category-option-label { flex: 1; min-inline-size: 0; overflow-wrap: anywhere; }
.ledger-category-option--active { background: var(--cl-fill-1); }
.ledger-category-option--selected {
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
  font-weight: var(--cl-weight-semibold);
  box-shadow: inset 0 0 0 1px var(--cl-accent-soft-border);
}
.ledger-category-option--selected.ledger-category-option--active { background: var(--cl-accent-soft); }
.ledger-category-option:active { background: var(--cl-fill-1); }
.ledger-category-option--selected:active { background: var(--cl-accent-soft); }
.ledger-category-check { flex: none; color: var(--cl-accent); }
.ledger-category-option:focus-visible { outline: 2px solid var(--cl-accent); outline-offset: -2px; }
@media (hover: hover) {
  .ledger-category-option:hover:not(.ledger-category-option--selected) { background: var(--cl-fill-1); }
}

.ledger-skeleton-list {
  margin-top: var(--cl-space-5);
  padding-block: var(--cl-space-2);
  overflow: hidden;
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-card);
}

/* 空账本：一块安静的瓷白浮雕，保留唯一主操作。 */
.ledger-empty {
  margin-top: var(--cl-space-4);
  padding: var(--cl-space-7) var(--cl-space-4);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-xl);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-card);
}
.ledger-empty .cl-empty-actions .cl-button--primary { min-width: 132px; }
.ledger-empty .cl-empty-actions .cl-button--ghost { background: var(--cl-surface); }
.ledger-empty--filtered { padding-block: var(--cl-space-7); }

.ledger-toast {
  position: fixed;
  z-index: var(--cl-z-toast);
  bottom: calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) * 2 + var(--cl-safe-bottom) + var(--cl-space-2));
  left: 50%;
  display: inline-flex;
  align-items: center;
  gap: var(--cl-space-2);
  max-width: calc(100vw - 2 * var(--cl-page-gutter));
  padding: 10px var(--cl-space-4);
  border-radius: var(--cl-radius-pill);
  color: var(--cl-text-1);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  white-space: nowrap;
  transform: translateX(-50%);
  animation: ledger-toast-in var(--cl-dur-state) var(--cl-ease-standard) both;
}
.ledger-toast svg { flex: none; color: var(--cl-accent); }

@keyframes ledger-toast-in {
  from { opacity: 0; transform: translate(-50%, 6px) scale(.96); }
  to { opacity: 1; transform: translate(-50%, 0) scale(1); }
}

:deep(.cl-day-head) { margin-bottom: 3px; }
:deep(.cl-day + .cl-day) { margin-top: 6px; }
:deep(.cl-row-text) { gap: 2px; }
:deep(.cl-row-main) { min-height: 48px; padding-block: 2px; }
.ledger-toast button { min-height: 44px; min-width: 44px; color: var(--cl-accent); font-weight: 600; }
.ledger-toast:has(button) { width: max-content; white-space: normal; padding-block: 2px; }
</style>
