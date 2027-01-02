<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useLedgerSession, usePagePosition } from '../composables/useLedgerSession'
import { useRoute, useRouter } from 'vue-router'
import { formatFen, formatFenInput, parseYuan } from '../domain/money'
import { localDate } from '../domain/date'
import type { Loan, LoanRepayment, LoanSummary } from '../domain/types'
import { db } from '../repositories/db'
import { loanRepository } from '../repositories/loan'
import { subscribeLedgerSync } from '../services/ledger-sync'

const route = useRoute()
const router = useRouter()
const enabled = ref(false)
const loading = ref(true)
const error = ref('')
const rows = ref<LoanSummary[]>([])
const session = useLedgerSession()
const filter = session.loanFilter
const restorePosition = usePagePosition(session, 'loans', ref(''), () => filter.value)
const selectedId = ref('')
const showLoanForm = ref(false)
const showRepaymentForm = ref(false)
const editingLoan = ref<Loan | undefined>()
const editingRepayment = ref<LoanRepayment | undefined>()
const formError = ref('')
const saving = ref(false)
const dialogRef = ref<HTMLElement | null>(null)
const formErrorRef = ref<HTMLElement | null>(null)
const dueDateInput = ref<HTMLInputElement | null>(null)
const pageTitle = ref<HTMLElement | null>(null)
let focusBeforeDialog: HTMLElement | null = null

const borrower = ref('')
const loanAmount = ref('')
const loanDate = ref(localDate())
const loanDueDate = ref('')
const loanAccount = ref('')
const loanNote = ref('')
const repaymentAmount = ref('')
const repaymentDate = ref(localDate())
const repaymentAccount = ref('')
const repaymentNote = ref('')

const selected = computed(() => rows.value.find((row) => row.id === selectedId.value))
const visibleRows = computed(() =>
  rows.value.filter(
    (row) =>
      filter.value === 'all' || (filter.value === 'settled' ? row.status === 'settled' : row.status !== 'settled'),
  ),
)
const today = localDate()
const dialogOpen = computed(() => showLoanForm.value || showRepaymentForm.value)

function dateLabel(value: string): string {
  const [year, month, day] = value.split('-')
  if (!year || !month || !day) return ''
  return `${year}年${Number(month)}月${Number(day)}日`
}

function openDatePicker(event: MouseEvent) {
  const input = event.currentTarget as HTMLInputElement
  try {
    input.showPicker?.()
  } catch (cause) {
    // 浏览器限制脚本唤起时，保留原生日期控件的默认点击行为。
    if (!(cause instanceof DOMException)) throw cause
  }
}

async function clearDueDate() {
  loanDueDate.value = ''
  await nextTick()
  dueDateInput.value?.focus()
}

async function focusPageTitle() {
  await nextTick()
  if (dialogOpen.value) return
  pageTitle.value?.focus({ preventScroll: true })
}

function dialogFocusables(): HTMLElement[] {
  if (!dialogRef.value) return []
  return Array.from(
    dialogRef.value.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    ),
  )
}

function onDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (saving.value) return
    event.preventDefault()
    closeForms()
    return
  }
  if (event.key !== 'Tab') return
  const focusables = dialogFocusables()
  if (!focusables.length) {
    event.preventDefault()
    return
  }
  // 按完整可聚焦列表循环：WebKit 默认会跳过按钮，原生 date 控件也会占用 Tab。
  const current = document.activeElement instanceof HTMLElement ? focusables.indexOf(document.activeElement) : -1
  const step = event.shiftKey ? -1 : 1
  const next = current === -1 ? (event.shiftKey ? focusables.length - 1 : 0) : (current + step + focusables.length) % focusables.length
  event.preventDefault()
  focusables[next]?.focus()
}

async function load() {
  loading.value = true
  try {
    enabled.value = await loanRepository.enabled()
    if (!enabled.value) {
      await router.replace('/')
      return
    }
    rows.value = await loanRepository.list()
    if (selectedId.value && !rows.value.some((row) => row.id === selectedId.value)) selectedId.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '借贷数据读取失败'
  } finally {
    loading.value = false
    if (enabled.value && !error.value) await restorePosition()
  }
}

function openNewLoan() {
  editingLoan.value = undefined
  borrower.value = ''
  loanAmount.value = ''
  loanDate.value = localDate()
  loanDueDate.value = ''
  loanAccount.value = ''
  loanNote.value = ''
  formError.value = ''
  showLoanForm.value = true
}

async function openEditLoan(row: LoanSummary) {
  editingLoan.value = await db.loans.get(row.id)
  if (!editingLoan.value) {
    error.value = '借出款已被删除，请刷新页面'
    return
  }
  borrower.value = row.borrower
  loanAmount.value = formatFenInput(row.amount)
  loanDate.value = row.date
  loanDueDate.value = row.dueDate ?? ''
  loanAccount.value = row.account ?? ''
  loanNote.value = row.note
  formError.value = ''
  selectedId.value = row.id
  showLoanForm.value = true
}

function openRepayment(row: LoanSummary, repayment?: LoanRepayment) {
  selectedId.value = row.id
  editingRepayment.value = repayment
  repaymentAmount.value = repayment ? formatFenInput(repayment.amount) : formatFenInput(row.remaining)
  repaymentDate.value = repayment?.date ?? localDate()
  repaymentAccount.value = repayment?.account ?? ''
  repaymentNote.value = repayment?.note ?? ''
  formError.value = ''
  showRepaymentForm.value = true
}

function showSaveError(cause: unknown) {
  formError.value = cause instanceof Error && cause.message ? cause.message : '保存失败，请重试'
  // 禁用保存按钮会使焦点离开弹窗，等错误提示渲染后再接回键盘操作。
  void nextTick(() => formErrorRef.value?.focus())
}

async function saveLoan() {
  if (saving.value) return
  saving.value = true
  formError.value = ''
  try {
    const item = await loanRepository.save(
      {
        id: editingLoan.value?.id,
        borrower: borrower.value,
        amount: parseYuan(loanAmount.value) as number,
        date: loanDate.value,
        dueDate: loanDueDate.value || undefined,
        account: loanAccount.value,
        note: loanNote.value,
      },
      editingLoan.value,
    )
    showLoanForm.value = false
    selectedId.value = item.id
    await load()
    await focusPageTitle()
  } catch (cause) {
    showSaveError(cause)
  } finally {
    saving.value = false
  }
}

async function saveRepayment() {
  if (saving.value || !selected.value) return
  saving.value = true
  formError.value = ''
  try {
    await loanRepository.saveRepayment(
      {
        id: editingRepayment.value?.id,
        loanId: selected.value.id,
        amount: parseYuan(repaymentAmount.value) as number,
        date: repaymentDate.value,
        account: repaymentAccount.value,
        note: repaymentNote.value,
      },
      editingRepayment.value,
    )
    showRepaymentForm.value = false
    await load()
    await focusPageTitle()
  } catch (cause) {
    showSaveError(cause)
  } finally {
    saving.value = false
  }
}

async function removeLoan(row: LoanSummary) {
  if (!window.confirm(`确定删除“${row.borrower}”的借出款吗？`)) return
  try {
    const raw = await db.loans.get(row.id)
    if (!raw) throw new Error('借出款已被删除')
    await loanRepository.remove(row.id, raw)
    selectedId.value = ''
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败，请重试'
  }
}

async function removeRepayment(item: LoanRepayment) {
  if (!window.confirm('确定删除这笔归还记录吗？')) return
  try {
    const raw = await db.loanRepayments.get(item.id)
    if (!raw) throw new Error('归还记录已被删除')
    await loanRepository.removeRepayment(item.id, raw)
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败，请重试'
  }
}

function closeForms() {
  if (!saving.value) {
    showLoanForm.value = false
    showRepaymentForm.value = false
    formError.value = ''
  }
}

watch(dialogOpen, (open) => {
  if (open) {
    const active = document.activeElement
    focusBeforeDialog = active instanceof HTMLElement && active !== document.body ? active : null
    dialogRef.value?.focus({ preventScroll: true })
  } else if (focusBeforeDialog) {
    const target = focusBeforeDialog
    focusBeforeDialog = null
    if (document.contains(target)) target.focus({ preventScroll: true })
  }
}, { flush: 'post' })

let stopSync: (() => void) | undefined
onMounted(() => {
  void load()
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') void load()
  })
  if (route.query.new === '1') openNewLoan()
})
onUnmounted(() => stopSync?.())
</script>

<template>
  <section class="loans-page">
    <div class="loans-head">
      <div>
        <p class="cl-eyebrow">LOAN MANAGEMENT</p>
        <h1 ref="pageTitle" class="cl-large-title" tabindex="-1">借贷管理</h1>
      </div>
      <button class="cl-button cl-button--primary" type="button" @click="openNewLoan">借出一笔</button>
    </div>
    <p v-if="error" class="loans-error" role="alert">{{ error }}</p>
    <div class="loan-filter" role="tablist" aria-label="借贷筛选">
      <button
        v-for="item in [
          { key: 'open', label: '未结清' },
          { key: 'settled', label: '已结清' },
          { key: 'all', label: '全部' },
        ]"
        :key="item.key"
        type="button"
        role="tab"
        :aria-selected="filter === item.key"
        :class="{ active: filter === item.key }"
        @click="filter = item.key as typeof filter"
      >
        {{ item.label }}
      </button>
    </div>
    <div v-if="loading" class="cl-empty"><p class="cl-empty-title">正在读取借贷记录…</p></div>
    <div v-else-if="!visibleRows.length" class="cl-empty">
      <p class="cl-empty-title">还没有借出款</p>
      <p class="cl-empty-copy">开启借贷管理后，记录借出款和分次归还。</p>
      <button class="cl-button cl-button--primary" type="button" @click="openNewLoan">借出一笔</button>
    </div>
    <div v-else class="loan-list">
      <article
        v-for="row in visibleRows"
        :key="row.id"
        class="loan-card"
        :class="{ selected: selectedId === row.id }"
        @click="selectedId = row.id"
      >
        <div class="loan-card-main">
          <strong>{{ row.borrower }}</strong
          ><span>借出 ¥{{ formatFen(row.amount) }} · {{ row.date }}</span
          ><small v-if="row.dueDate">预计 {{ row.dueDate }}<b v-if="row.overdue"> · 已逾期</b></small>
        </div>
        <div class="loan-card-side">
          <strong>待收 ¥{{ formatFen(row.remaining) }}</strong
          ><small>{{ row.status === 'settled' ? '已结清' : row.status === 'partial' ? '部分归还' : '待归还' }}</small>
        </div>
        <div v-if="selectedId === row.id" class="loan-actions">
          <button v-if="row.status !== 'settled'" type="button" @click.stop="openRepayment(row)">记录归还</button>
          <button type="button" @click.stop="openEditLoan(row)">编辑</button>
          <button
            type="button"
            :disabled="row.repayments.length > 0"
            :title="row.repayments.length ? '已有归还记录，不能删除借出款' : undefined"
            :aria-describedby="row.repayments.length ? `loan-delete-reason-${row.id}` : undefined"
            :aria-label="row.repayments.length ? '删除（已有归还记录，不能删除借出款）' : undefined"
            @click.stop="removeLoan(row)"
          >
            删除
          </button>
        </div>
        <p
          v-if="selectedId === row.id && row.repayments.length"
          :id="`loan-delete-reason-${row.id}`"
          class="loan-delete-hint"
        >
          已有归还记录，不能删除借出款；请先删除相关归还记录。
        </p>
        <div v-if="selectedId === row.id && row.repayments.length" class="repayment-list">
          <h3>归还记录</h3>
          <div v-for="item in row.repayments" :key="item.id" class="repayment-row">
            <span
              >{{ item.date }} · ¥{{ formatFen(item.amount) }}<small v-if="item.note">{{ item.note }}</small></span
            ><span
              ><button type="button" @click.stop="openRepayment(row, item)">编辑</button
              ><button type="button" @click.stop="removeRepayment(item)">删除</button></span
            >
          </div>
        </div>
      </article>
    </div>
  </section>

  <Teleport to="body">
    <div v-if="showLoanForm || showRepaymentForm" class="loan-backdrop" @click.self="closeForms">
      <section
        ref="dialogRef"
        class="loan-dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="showLoanForm ? 'loan-form-title' : 'repayment-form-title'"
        tabindex="-1"
        @keydown="onDialogKeydown"
      >
        <h2 :id="showLoanForm ? 'loan-form-title' : 'repayment-form-title'">
          {{ showLoanForm ? (editingLoan ? '编辑借出款' : '借出一笔') : editingRepayment ? '编辑归还' : '记录归还' }}
        </h2>
        <template v-if="showLoanForm">
          <label>借款人<input v-model="borrower" autocomplete="off" placeholder="例如：小王" /></label>
          <label>借出金额（元）<input v-model="loanAmount" inputmode="decimal" placeholder="0.00" /></label>
          <div class="loan-date-pair">
            <div class="loan-date-field">
              <span class="loan-date-name">借出日期</span>
              <span class="loan-date-control">
                <span class="loan-date-value" aria-hidden="true">{{ dateLabel(loanDate) || '选择日期' }}</span>
                <input
                  v-model="loanDate"
                  class="loan-date-input"
                  type="date"
                  :max="today"
                  aria-label="借出日期"
                  @click="openDatePicker"
                />
              </span>
            </div>
            <div class="loan-date-field">
              <span class="loan-date-name">预计归还日期</span>
              <span v-if="!loanDueDate" class="loan-date-optional">可选</span>
              <span class="loan-date-control">
                <span
                  class="loan-date-value"
                  :class="{ 'loan-date-value--empty': !loanDueDate }"
                  aria-hidden="true"
                >{{ dateLabel(loanDueDate) || '选择日期' }}</span>
                <input
                  v-model="loanDueDate"
                  ref="dueDateInput"
                  class="loan-date-input"
                  type="date"
                  :min="loanDate"
                  aria-label="预计归还日期（可选）"
                  @click="openDatePicker"
                />
              </span>
              <button
                v-if="loanDueDate"
                type="button"
                class="loan-date-clear"
                aria-label="清除预计归还日期"
                @click="clearDueDate"
              >
                清除
              </button>
            </div>
          </div>
          <label>借出账户（可选）<input v-model="loanAccount" placeholder="例如：现金、银行卡" /></label>
          <label>备注（可选）<textarea v-model="loanNote" rows="2" /></label>
        </template>
        <template v-else>
          <p class="loan-form-hint">{{ selected?.borrower }} · 待收回 ¥{{ formatFen(selected?.remaining ?? 0) }}</p>
          <label>归还金额（元）<input v-model="repaymentAmount" inputmode="decimal" placeholder="0.00" /></label>
          <label>
            归还日期
            <input v-model="repaymentDate" type="date" :min="selected?.date" :max="today" @click="openDatePicker" />
          </label>
          <label>到账账户（可选）<input v-model="repaymentAccount" /></label>
          <label>备注（可选）<textarea v-model="repaymentNote" rows="2" /></label>
        </template>
        <p v-if="formError" ref="formErrorRef" class="loans-error loan-form-error" role="alert" tabindex="-1">
          {{ formError }}
        </p>
        <div class="loan-dialog-actions">
          <button type="button" @click="closeForms">取消</button>
          <button class="primary" type="button" :disabled="saving" @click="showLoanForm ? saveLoan() : saveRepayment()">
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.loans-page {
  padding-bottom: 110px;
}
.loans-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}
.loans-head h1 {
  margin: 0;
}
.loan-filter {
  display: flex;
  gap: 6px;
  margin: 22px 0 14px;
  padding: 4px;
  border-radius: 14px;
  background: var(--cl-fill-1);
}
.loan-filter button {
  flex: 1;
  min-height: 40px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--cl-text-3);
  font: inherit;
}
.loan-filter button.active {
  background: var(--cl-surface);
  color: var(--cl-accent);
  font-weight: 600;
  box-shadow: var(--cl-shadow-1);
}
.loan-list {
  display: grid;
  gap: 12px;
}
.loan-card {
  padding: 16px;
  border: 1px solid var(--cl-line);
  border-radius: 18px;
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
}
.loan-card.selected {
  border-color: var(--cl-accent-soft-border);
}
.loan-card-main,
.loan-card-side {
  display: grid;
  gap: 4px;
}
.loan-card {
  position: relative;
  padding-right: 150px;
}
.loan-card-main strong {
  color: var(--cl-text-1);
  font-size: 18px;
}
.loan-card-main span,
.loan-card-main small,
.loan-card-side small {
  color: var(--cl-text-3);
  font-size: 13px;
}
.loan-card-main b {
  color: var(--cl-danger);
}
.loan-card-side {
  position: absolute;
  top: 16px;
  right: 16px;
  text-align: right;
}
.loan-card-side strong {
  color: var(--cl-accent);
  font-size: 14px;
}
.loan-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--cl-line);
}
.loan-actions button,
.repayment-row button {
  min-height: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: var(--cl-fill-1);
  color: var(--cl-text-2);
  font: inherit;
  font-size: 13px;
}
.loan-actions button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.loan-delete-hint {
  margin: 8px 0 0;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
}
.repayment-list {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--cl-line);
}
.repayment-list h3 {
  margin: 0 0 8px;
  font-size: 14px;
}
.repayment-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  color: var(--cl-text-2);
  font-size: 13px;
}
.repayment-row small {
  display: block;
  color: var(--cl-text-3);
}
.repayment-row span:last-child {
  display: flex;
  gap: 5px;
}
.loan-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: end center;
  padding: calc(16px + env(safe-area-inset-top)) 16px calc(16px + env(safe-area-inset-bottom));
  background: rgb(0 0 0 / 30%);
}
.loan-dialog {
  width: min(100%, 420px);
  max-height: 100%;
  overflow: auto;
  padding: 20px;
  border-radius: 22px 22px 16px 16px;
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-3);
}
.loan-dialog h2 {
  margin: 0 0 16px;
  font-size: 20px;
}
.loan-dialog label {
  display: grid;
  gap: 6px;
  margin-top: 12px;
  color: var(--cl-text-2);
  font-size: 13px;
}
.loan-dialog input,
.loan-dialog textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid var(--cl-line);
  border-radius: 10px;
  background: var(--cl-bg);
  color: var(--cl-text-1);
  font: inherit;
  /* 避免继承标签的 13px 字号，触发 iOS 聚焦放大。 */
  font-size: var(--cl-fs-body);
}
.loan-dialog textarea {
  min-height: 72px;
  resize: vertical;
}
/* 两个日期共用原记账表单的双列控件：可见文本由 DOM 绘制，原生 date 只负责唤起选择器。 */
.loan-date-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: var(--cl-space-2);
}
.loan-date-field {
  display: grid;
  grid-template-areas:
    'name action'
    'date date';
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: minmax(var(--cl-hit-min), auto) auto;
  align-items: center;
  /* 给清除按钮留出触摸间距，避免浏览器将日期框边缘的轻触分配给它。 */
  gap: var(--cl-space-2) var(--cl-space-1);
  min-width: 0;
  color: var(--cl-text-2);
  font-size: 13px;
}
.loan-date-name {
  grid-area: name;
  white-space: nowrap;
}
.loan-date-optional {
  grid-area: action;
  color: var(--cl-text-4);
  font-size: var(--cl-fs-caption);
}
.loan-date-clear {
  grid-area: action;
  min-inline-size: var(--cl-hit-min);
  min-block-size: var(--cl-hit-min);
  padding-inline: var(--cl-space-1);
  border-radius: var(--cl-radius-xs);
  color: var(--cl-accent);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}
.loan-date-clear:active {
  background: var(--cl-accent-soft);
}
.loan-date-control {
  grid-area: date;
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: var(--cl-hit-min);
  padding: 10px 8px;
  box-shadow: inset 0 0 0 1px var(--cl-line);
  border-radius: 10px;
  background: var(--cl-bg);
  color: var(--cl-text-1);
}
.loan-date-control:focus-within {
  outline: 2px solid var(--cl-accent);
  outline-offset: 2px;
}
.loan-date-value {
  min-width: 0;
  overflow: hidden;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-variant-numeric: var(--cl-num-variant);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.loan-date-value--empty {
  color: var(--cl-text-4);
}
.loan-dialog .loan-date-input {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  opacity: 0;
  cursor: pointer;
}
.loan-dialog .loan-date-input:focus-visible {
  outline: none;
}
.loan-form-hint {
  margin: -4px 0 4px;
  color: var(--cl-text-3);
  font-size: 13px;
}
.loan-dialog-actions {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}
.loan-dialog-actions button {
  flex: 1;
  min-height: 44px;
  border: 0;
  border-radius: 12px;
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
  font: inherit;
  font-weight: 600;
}
.loan-dialog-actions .primary {
  background: var(--cl-accent-fill);
  color: var(--cl-on-accent);
}
.loan-dialog-actions button:disabled {
  opacity: 0.5;
}
.loans-error {
  margin: 12px 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--cl-danger-soft);
  color: var(--cl-danger);
  font-size: 13px;
}
@media (max-width: 359px) {
  .loan-card {
    padding-right: 12px;
    padding-top: 62px;
  }
  .loan-card-side {
    top: 16px;
    left: 16px;
    right: auto;
    text-align: left;
  }
  .loans-head .cl-button {
    padding-inline: 10px;
  }
  .loan-backdrop {
    padding-inline: 8px;
  }
  .loan-dialog {
    padding: 16px 14px;
  }
  .loan-dialog h2 {
    margin-bottom: var(--cl-space-2);
  }
  .loan-dialog label {
    gap: var(--cl-space-1);
    margin-top: var(--cl-space-2);
  }
  .loan-dialog textarea {
    min-height: 56px;
  }
  .loan-dialog-actions {
    margin-top: var(--cl-space-2);
  }
  .loan-date-pair {
    gap: 8px;
  }
  .loan-date-control {
    padding-inline: 6px;
  }
}
</style>
