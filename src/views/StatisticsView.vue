<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ledgerRepository } from '../repositories/ledger'
import { formatFen } from '../domain/money'
import { localDate, monthKey, monthLabel, shiftMonthKey } from '../domain/date'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import type { Transaction, Category } from '../domain/types'
/* 月份与悬浮顶栏的月份胶囊共享；无壳时退回页面自己的 ref */
const headerMonth = useHeaderMonth()
const month = headerMonth?.month ?? ref(monthKey(localDate()))
const rows=ref<Transaction[]>([]), categories=ref<Category[]>([])
const expense=computed(()=>rows.value.filter(r=>r.type==='expense').reduce((s,r)=>s+r.amount,0)), income=computed(()=>rows.value.filter(r=>r.type==='income').reduce((s,r)=>s+r.amount,0))
const ranking=computed(()=>{const map=new Map<string,number>();rows.value.filter(r=>r.type==='expense').forEach(r=>map.set(r.categoryId,(map.get(r.categoryId)??0)+r.amount));return [...map].map(([id,value])=>({id,value,name:categories.value.find(c=>c.id===id)?.name??'其他'})).sort((a,b)=>b.value-a.value)})
async function load(){[rows.value,categories.value]=await Promise.all([ledgerRepository.list(month.value),ledgerRepository.categories()])}
watch(month, () => { void load() })
function shift(d:number){ if (headerMonth) { headerMonth.shift(d); return } month.value = shiftMonthKey(month.value, d) }
onMounted(load)
</script>
<template><section class="heading-row"><div><p class="eyebrow">MONTHLY OVERVIEW</p><h1>统计</h1></div><template v-if="!headerMonth"><button class="month-switch" @click="shift(-1)">‹</button><strong class="month-label">{{ monthLabel(month) }}</strong><button class="month-switch" @click="shift(1)">›</button></template></section>
  <div class="stats-summary"><div><span>总支出</span><strong>¥{{formatFen(expense)}}</strong></div><div><span>总收入</span><strong>¥{{formatFen(income)}}</strong></div><div><span>结余</span><strong>¥{{formatFen(income-expense)}}</strong></div></div>
  <section class="panel"><h2>支出分类</h2><div v-if="!ranking.length" class="muted-empty">本月还没有支出记录</div><div v-for="item in ranking" :key="item.id" class="rank-row"><div class="rank-title"><strong>{{item.name}}</strong><span>¥{{formatFen(item.value)}} · {{expense?Math.round(item.value/expense*100):0}}%</span></div><div class="progress-track"><div class="progress-fill" :style="{width:`${expense?item.value/expense*100:0}%`}"></div></div></div></section>
</template>
