<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ledgerRepository } from '../repositories/ledger'
import { db } from '../repositories/db'
import { localDate } from '../domain/date'
import { parseYuan } from '../domain/money'
import type { Category, Transaction, TransactionType } from '../domain/types'
const route=useRoute(), router=useRouter()
const type=ref<TransactionType>('expense'), amount=ref(''), categoryId=ref('expense-0'), date=ref(localDate()), note=ref(''), categories=ref<Category[]>([]), editingId=ref<string>()
const available = computed(()=>categories.value.filter(c=>c.type===type.value&&c.isActive))
const valid = computed(()=>parseYuan(amount.value)!==null&&parseYuan(amount.value)! > 0&&!!categoryId.value&&!!date.value)
async function load(){ categories.value=await ledgerRepository.categories(); const id=String(route.query.id??''); if(id){ const row=await db.transactions.get(id); if(row){editingId.value=row.id;type.value=row.type;amount.value=(row.amount/100).toFixed(2);categoryId.value=row.categoryId;date.value=row.date;note.value=row.note} } else categoryId.value=type.value==='expense'?'expense-0':'income-0' }
function key(k:string){if(k==='⌫'){amount.value=amount.value.slice(0,-1);return}if(k==='.'&&amount.value.includes('.'))return;if(amount.value.includes('.')&&amount.value.split('.')[1].length>=2)return;if(amount.value.length>=10)return;amount.value=amount.value==='0'&&k!=='.'?k:amount.value+k}
async function save(){const fen=parseYuan(amount.value);if(fen===null||fen<=0)return;const now=Date.now();const item:Transaction={id:editingId.value??crypto.randomUUID(),type:type.value,amount:fen,categoryId:categoryId.value,date:date.value,note:note.value.trim(),createdAt:now,updatedAt:now};await ledgerRepository.save(item);router.push('/')}
onMounted(load)
</script>
<template>
  <section class="record-page"><div class="heading-row"><div><p class="eyebrow">NEW TRANSACTION</p><h1>{{ editingId?'编辑账单':'记一笔' }}</h1></div><button class="text-button" @click="router.push('/')">取消</button></div>
  <div class="type-switch"><button :class="{active:type==='expense'}" @click="type='expense';categoryId='expense-0'">支出</button><button :class="{active:type==='income'}" @click="type='income';categoryId='income-0'">收入</button></div>
  <div class="amount-entry"><span>金额（元）</span><div><small>¥</small>{{ amount || '0' }}</div></div>
  <div class="field-label">选择分类</div><div class="category-grid"><button v-for="c in available" :key="c.id" :class="{chosen:categoryId===c.id}" @click="categoryId=c.id"><span>{{ c.icon }}</span><small>{{ c.name }}</small></button></div>
  <div class="form-fields"><label>日期<input v-model="date" type="date" /></label><label>备注<input v-model="note" maxlength="100" placeholder="这笔钱花在哪里？" /></label></div>
  <div class="number-pad"><button v-for="k in ['1','2','3','4','5','6','7','8','9','.','0','⌫']" :key="k" @click="key(k)">{{ k }}</button></div>
  <button class="primary-button save-button" :disabled="!valid" @click="save">保存账单</button></section>
</template>
