<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ledgerRepository } from '../repositories/ledger'
import { formatFen } from '../domain/money'
import { localDate, monthKey, monthLabel } from '../domain/date'
import type { Transaction, Category } from '../domain/types'

const route = useRoute()
const router = useRouter()
const ledgerEmpty = inject<Ref<boolean> | null>('ledgerEmpty', null)
const month = ref(monthKey(localDate()))
const rows = ref<Transaction[]>([])
const categories = ref<Category[]>([])
const totals = ref({ income: 0, expense: 0 })
const saved = ref(false)
let savedTimer: number | undefined
const balance = computed(() => totals.value.income - totals.value.expense)
const grouped = computed(() => {
  const map = new Map<string, Transaction[]>()
  for (const row of rows.value) map.set(row.date, [...(map.get(row.date) ?? []), row])
  return [...map.entries()].sort((a,b) => b[0].localeCompare(a[0]))
})
const categoryName = (id: string) => categories.value.find(c => c.id === id)?.name ?? '其他'
async function load() { [rows.value, categories.value, totals.value] = await Promise.all([ledgerRepository.list(month.value), ledgerRepository.categories(), ledgerRepository.totals(month.value)]); if (ledgerEmpty) ledgerEmpty.value = rows.value.length === 0 }
function shiftMonth(delta: number) { const [y,m] = month.value.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); month.value = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; load() }
async function remove(id: string) { if (confirm('确定删除这笔账单吗？')) { await ledgerRepository.remove(id); await load() } }

onMounted(async () => {
  await load()
  if (route.query.saved === '1') {
    saved.value = true
    router.replace({ path: '/', query: {} })
    savedTimer = window.setTimeout(() => { saved.value = false }, 1800)
  }
})
onUnmounted(() => { if (savedTimer) window.clearTimeout(savedTimer) })
</script>
<template>
  <section class="heading-row"><div><p class="eyebrow">YOUR MONEY, CLEARLY</p><h1>账本</h1></div><button class="month-switch" @click="shiftMonth(-1)">‹</button><strong class="month-label">{{ monthLabel(month) }}</strong><button class="month-switch" @click="shiftMonth(1)">›</button></section>
  <section class="summary-card"><div class="summary-label">本月支出</div><div class="main-amount">¥{{ formatFen(totals.expense) }}</div><div class="summary-bottom"><div><span>收入</span><strong>¥{{ formatFen(totals.income) }}</strong></div><div><span>结余</span><strong :class="balance < 0 ? 'negative' : ''">¥{{ formatFen(balance) }}</strong></div></div></section>
  <div class="list-heading"><h2>收支明细</h2><span>{{ rows.length }} 笔记录</span></div>
  <div v-if="!rows.length" class="empty-state"><div class="empty-symbol">＋</div><strong>还没有账单</strong><p>记下第一笔收支，让生活更清晰。</p><button class="primary-button" @click="router.push('/record')">记一笔</button></div>
  <section v-for="[date, items] in grouped" :key="date" class="day-group"><div class="day-heading"><strong>{{ date === localDate() ? '今天' : date }}</strong><span>{{ items.length }} 笔</span></div><article v-for="item in items" :key="item.id" class="transaction-row" @click="router.push({ path:'/record', query:{ id:item.id } })"><div class="category-icon">{{ categories.find(c => c.id === item.categoryId)?.icon ?? '其' }}</div><div class="transaction-info"><strong>{{ categoryName(item.categoryId) }}</strong><small>{{ item.note || '—' }}</small></div><strong class="transaction-amount" :class="item.type">{{ item.type === 'income' ? '+' : '−' }}¥{{ formatFen(item.amount) }}</strong><button class="delete-button" aria-label="删除" @click.stop="remove(item.id)">×</button></article></section>
  <button v-if="rows.length" class="floating-add" @click="router.push('/record')">＋ <span>记一笔</span></button>
  <p v-if="saved" class="save-toast" role="status">已保存</p>
</template>
<style scoped>
.summary-card { margin-bottom: 16px; }
.list-heading { margin-bottom: 8px; }
.empty-state { padding: 26px 14px 14px; }
.empty-state p { margin: 6px 0 14px; }
.empty-symbol { width: 40px; height: 40px; margin-bottom: 10px; }
.save-toast { position: fixed; z-index: 9; bottom: calc(140px + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); background: #222; color: #fff; padding: 9px 16px; border-radius: 999px; font-size: 12px; letter-spacing: .5px; }
</style>
