<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DayGroup from '../components/DayGroup.vue'
import HeroCard from '../components/HeroCard.vue'
import TransactionRow from '../components/TransactionRow.vue'
import BirthdayGiftEntry from '../components/birthday/BirthdayGiftEntry.vue'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import { currentMonthKey } from '../domain/date'
import { ledgerRepository } from '../repositories/ledger'
import type { Category, Transaction } from '../domain/types'
import { groupTransactionsByDay } from './ledger-summary'

const route = useRoute()
const router = useRouter()
const ledgerEmpty = inject<Ref<boolean> | null>('ledgerEmpty', null)
const birthdayGiftVisible = inject<Ref<boolean> | null>('birthdayGiftVisible', null)
const openBirthdayGift = inject<(() => void) | null>('openBirthdayGift', null)

/* 月份与悬浮顶栏的月份胶囊共享（壳通过 provide 注入） */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(currentMonthKey())

const rows = ref<Transaction[]>([])
const categories = ref<Category[]>([])
const totals = ref({ income: 0, expense: 0 })
const totalCount = ref(0)
const loading = ref(true)
const error = ref('')
const saved = ref(false)
let savedTimer: number | undefined
/* 请求序号：快速连点月份时只落最后一次结果（06 §2.4） */
let requestSeq = 0

const balance = computed(() => totals.value.income - totals.value.expense)
const grouped = computed(() => groupTransactionsByDay(rows.value))
const isCurrentMonth = computed(() => month.value === currentMonthKey())
/* 空账本（整个库 0 笔）与「本月无记录」文案不同，口径见 06 §2.4 L2/L3 */
const isEmptyLedger = computed(() => totalCount.value === 0)

const findCategory = (id: string) => categories.value.find((item) => item.id === id)
const categoryName = (id: string) => findCategory(id)?.name ?? '其他'
const categoryIcon = (id: string) => findCategory(id)?.icon ?? '其'

async function load() {
  const seq = ++requestSeq
  try {
    const [monthRows, categoryRows, monthTotals, count] = await Promise.all([
      ledgerRepository.list(month.value),
      ledgerRepository.categories(),
      ledgerRepository.totals(month.value),
      ledgerRepository.count(),
    ])
    if (seq !== requestSeq) return
    rows.value = monthRows
    categories.value = categoryRows
    totals.value = monthTotals
    totalCount.value = count
    error.value = ''
    if (ledgerEmpty) ledgerEmpty.value = count === 0
  } catch (loadError) {
    if (seq !== requestSeq) return
    console.error(loadError)
    error.value = '账本暂时读不出来'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(month, () => { void load() })

function openEdit(id: string) { void router.push({ path: '/record', query: { id } }) }
function goRecord() { void router.push('/record') }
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

onMounted(async () => {
  await load()
  if (route.query.saved === '1') showSavedToast()
})
onUnmounted(() => { if (savedTimer) window.clearTimeout(savedTimer) })
</script>

<template>
  <section class="ledger-head">
    <div class="ledger-head-copy">
      <p class="cl-eyebrow">YOUR MONEY, CLEARLY</p>
      <h1 class="cl-large-title">账本</h1>
    </div>
    <BirthdayGiftEntry v-if="birthdayGiftVisible" @open="openBirthdayGift?.()" />
  </section>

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
    <HeroCard :expense="totals.expense" :income="totals.income" :balance="balance" />

    <div v-if="rows.length" class="ledger-section">
      <h2 class="ledger-section-title">收支明细</h2>
      <span class="ledger-section-count">{{ rows.length }} 笔</span>
    </div>

    <DayGroup
      v-for="group in grouped"
      :key="group.date"
      :label="group.label"
      :count="group.items.length"
      :total="group.expense"
    >
      <TransactionRow
        v-for="item in group.items"
        :key="item.id"
        :id="item.id"
        :name="categoryName(item.categoryId)"
        :icon="categoryIcon(item.categoryId)"
        :note="item.note"
        :amount="item.amount"
        :type="item.type"
        @edit="openEdit"
      />
    </DayGroup>

    <div v-if="!rows.length" class="cl-empty">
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
  </template>

  <p v-if="saved" class="ledger-toast" role="status">已保存</p>

  <!-- 记账 Modal 作为子路由渲染在这里（dialog 自带 top-layer，不占布局） -->
  <RouterView />
</template>

<style scoped>
.ledger-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--cl-space-3);
  margin-bottom: var(--cl-space-4);
}

.ledger-head-copy {
  display: grid;
  gap: var(--cl-space-1);
  min-width: 0;
}

.ledger-section {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--cl-space-2);
  margin-top: var(--cl-space-6);
}

.ledger-section-title {
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-text-1);
}

.ledger-section-count {
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  color: var(--cl-text-3);
  font-variant-numeric: var(--cl-num-variant);
}

.ledger-skeleton-list {
  margin-top: var(--cl-space-6);
  padding-block: var(--cl-space-2);
  overflow: hidden;
  border: var(--cl-hairline) solid var(--cl-line-strong);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface-translucent);
}

.ledger-toast {
  position: fixed;
  z-index: var(--cl-z-toast);
  bottom: var(--cl-toast-inset);
  left: 50%;
  transform: translateX(-50%);
  padding: var(--cl-space-2) var(--cl-space-4);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-text-1);
  color: var(--cl-bg);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  box-shadow: var(--cl-shadow-2);
}
</style>
