<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ledgerRepository } from '../repositories/ledger'
import { localDate } from '../domain/date'
import { createId } from '../domain/id'
import { applyAmountKey, formatFenInput, isValidAmountFen, parseYuan } from '../domain/money'
import type { Category, TransactionType } from '../domain/types'
import { saveRecord } from './record-save'

const route = useRoute()
const router = useRouter()
const categories = ref<Category[]>([])
const type = ref<TransactionType>('expense')
const amount = ref('')
const categoryId = ref('')
const date = ref(localDate())
const note = ref('')
const editingId = ref('')
const createdAt = ref(0)
const saving = ref(false)
const loadError = ref('')
const formError = ref('')

const available = computed(() => categories.value.filter(c => c.type === type.value && c.isActive))
const amountFen = computed(() => parseYuan(amount.value))
const amountError = computed(() => {
  if (!amount.value) return ''
  if (amountFen.value === null) return '金额格式不正确'
  if (amountFen.value === 0 && !amount.value.endsWith('.')) return '金额必须大于 0'
  return ''
})
const dateError = computed(() => {
  if (!date.value) return '请选择日期'
  if (date.value > localDate()) return '不能记录未来日期'
  return ''
})
const canSave = computed(() => !loadError.value && isValidAmountFen(amountFen.value) && !!categoryId.value && !dateError.value)
const isEditing = computed(() => !!editingId.value)

function selectType(next: TransactionType) {
  if (type.value === next) return
  type.value = next
  categoryId.value = available.value[0]?.id ?? ''
}
function pressKey(key: string) { amount.value = applyAmountKey(amount.value, key) }
function clearAmount() { amount.value = '' }
function goBack() { router.push('/') }

async function load() {
  categories.value = await ledgerRepository.categories()
  const id = String(route.query.id ?? '')
  if (!id) { categoryId.value = available.value[0]?.id ?? ''; return }
  const row = await ledgerRepository.get(id)
  if (!row) { loadError.value = '账单不存在或已被删除'; return }
  editingId.value = row.id
  createdAt.value = row.createdAt
  type.value = row.type
  amount.value = formatFenInput(row.amount)
  categoryId.value = row.categoryId
  date.value = row.date
  note.value = row.note
}

async function save() {
  if (saving.value || !canSave.value) return
  await saveRecord(
    {
      editingId: editingId.value,
      type: type.value,
      amount: amountFen.value as number,
      categoryId: categoryId.value,
      date: date.value,
      note: note.value,
      createdAt: createdAt.value
    },
    {
      createId,
      save: ledgerRepository.save,
      navigate: () => router.push({ path: '/', query: { saved: '1' } }),
      setSaving: value => { saving.value = value },
      setError: message => { formError.value = message }
    }
  )
}

async function remove() {
  if (!editingId.value) return
  if (!confirm('确定删除这笔账单吗？删除后无法恢复。')) return
  try {
    await ledgerRepository.remove(editingId.value)
    router.push('/')
  } catch {
    formError.value = '删除失败，请稍后重试'
  }
}

onMounted(load)
</script>
<template>
  <section class="record-page">
    <div class="record-scroll">
      <div class="heading-row">
        <div><p class="eyebrow">{{ isEditing ? 'EDIT TRANSACTION' : 'NEW TRANSACTION' }}</p><h1>{{ isEditing ? '编辑账单' : '记一笔' }}</h1></div>
        <button v-if="isEditing" class="text-button danger" @click="remove">删除</button>
        <button class="text-button" @click="goBack">取消</button>
      </div>
      <p v-if="loadError" class="form-error form-error-top">{{ loadError }}</p>
      <template v-else>
        <p v-if="formError" class="form-error form-error-top">{{ formError }}</p>
        <div class="type-switch">
          <button :class="{ active: type === 'expense' }" @click="selectType('expense')">支出</button>
          <button :class="{ active: type === 'income' }" @click="selectType('income')">收入</button>
        </div>
        <div class="amount-entry">
          <span>金额（元）</span>
          <button v-if="amount" class="clear-amount" @click="clearAmount">清空</button>
          <div><small>¥</small>{{ amount || '0' }}</div>
          <p v-if="amountError" class="form-error">{{ amountError }}</p>
        </div>
        <div class="field-label">选择分类</div>
        <div class="category-grid">
          <button v-for="c in available" :key="c.id" :class="{ chosen: categoryId === c.id }" @click="categoryId = c.id"><span>{{ c.icon }}</span><small>{{ c.name }}</small></button>
        </div>
        <div class="form-fields form-fields-stacked">
          <label>日期<input v-model="date" type="date" :max="localDate()" /></label>
          <label>备注<input v-model="note" maxlength="100" :placeholder="type === 'expense' ? '这笔钱花在哪里？' : '这笔收入来自哪里？'" /></label>
        </div>
        <p v-if="dateError" class="form-error">{{ dateError }}</p>
      </template>
    </div>
    <div v-if="!loadError" class="record-footer">
      <div class="number-pad">
        <button v-for="k in ['1','2','3','4','5','6','7','8','9']" :key="k" @click="pressKey(k)">{{ k }}</button>
        <button @click="pressKey('.')">.</button>
        <button @click="pressKey('0')">0</button>
        <button aria-label="退格" @click="pressKey('del')">⌫</button>
      </div>
      <button class="primary-button save-button" :disabled="!canSave || saving" @click="save">{{ saving ? '保存中…' : isEditing ? '保存修改' : '保存账单' }}</button>
    </div>
  </section>
</template>
<style scoped>
.record-page { display: flex; flex-direction: column; flex: 1; min-height: 0; width: 100%; }
.record-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 2px 0 6px;
}
.record-page .heading-row { margin-bottom: 12px; align-items: flex-start; gap: 12px; }
.heading-row h1 { font-size: 26px; letter-spacing: -.6px; }
.heading-row .eyebrow { margin-bottom: 2px; }
.type-switch { margin-bottom: 2px; }
.type-switch button { padding: 8px; }
.amount-entry { position: relative; padding: 10px 5px 12px; }
.amount-entry > div { font-size: 38px; margin-top: 2px; }
.amount-entry small { font-size: 20px; }
.clear-amount { position: absolute; top: 8px; right: 4px; border: 0; background: none; color: var(--muted); font-size: 11px; padding: 4px 5px; }
.field-label { margin: 12px 0 8px; }
.category-grid { gap: 6px; }
.category-grid button { padding: 7px 3px; gap: 3px; border-radius: 9px; }
.category-grid button span { font-size: 15px; }
.category-grid button small { font-size: 9px; }
.form-fields-stacked { grid-template-columns: 1fr; gap: 8px; margin: 10px 0 2px; }
.form-fields label { gap: 4px; }
/* iOS Safari 会把小于 16px 的输入框聚焦自动放大；保持 16px 可避免进入缩放状态 */
.form-fields input { padding: 8px 10px; font-size: 16px; }
.form-error { color: #a45c4f; font-size: 11px; margin: 6px 0 0; }
.form-error-top { margin: 0 0 10px; }
.record-page .heading-row .text-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 44px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 11px;
  font-size: 16px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: background-color .15s ease, color .15s ease, transform .12s ease;
}
.record-page .heading-row .text-button:active {
  background: rgba(36, 38, 33, .06);
  transform: scale(.97);
}
.record-page .heading-row .text-button.danger { color: #a45c4f; }
.record-footer {
  flex-shrink: 0;
  padding: 8px 0 calc(8px + env(safe-area-inset-bottom));
  background: #f6f6f3;
  border-top: 1px solid var(--line);
}
.number-pad { gap: 6px; }
.number-pad button { height: 42px; font-size: 18px; }
.number-pad button:active { background: #e2e7dd; }
.save-button { margin-top: 8px; }
.category-grid button:active { background: #e6eadf; }
@media (max-height: 720px) {
  .number-pad button { height: 38px; font-size: 16px; }
  .category-grid button { padding: 6px 2px; }
  .record-footer { padding-top: 6px; }
}
@media (prefers-color-scheme: dark) {
  .record-footer { background: #171916; }
  .number-pad button:active { background: #3a4436; }
  .category-grid button:active { background: #313a2f; }
  .record-page .heading-row .text-button.danger { color: #d99182; }
  .record-page .heading-row .text-button:active { background: rgba(255, 255, 255, .08); }
}
</style>
