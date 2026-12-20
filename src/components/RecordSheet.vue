<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BottomSheet from './BottomSheet.vue'
import NumberPad from './NumberPad.vue'
import RecordFormFields from './RecordFormFields.vue'
import RefundPanel from './RefundPanel.vue'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import { useVisualViewport } from '../composables/useVisualViewport'
import { isValidLocalTime, localDate, localTime, monthKey } from '../domain/date'
import { createId } from '../domain/id'
import { applyAmountKey, formatFen, formatFenInput, isValidAmountFen, parseYuan } from '../domain/money'
import { ledgerRepository } from '../repositories/ledger'
import { refundRepository } from '../repositories/refund'
import { refundSummary } from '../domain/refund'
import { deleteRecord, saveRecord } from '../views/record-save'
import { suggestProjects } from '../domain/project-suggestions'
import { buildCategoryRankings } from '../domain/category-suggestions'
import type { Category, Refund, Transaction, TransactionType } from '../domain/types'
import { recordsEqual } from '../domain/record-equality'
import { registerDraftGuard, subscribeLedgerSync, type LedgerSyncEvent } from '../services/ledger-sync'

/**
 * 记账 Modal（Phase 1.4.4a 起由底部 Sheet 改为近全屏 Modal；新增 / 编辑同源）：
 * - editingId 为空 = 新建；有值 = 编辑（回填并保留原 id / createdAt）；
 * - 删除确认是**同一个 Modal 内的 mode 切换**，不新建第二个弹层、不弹原生确认框；
 * - 保存成功：关闭 Modal → 回账本 /（带 saved=1，由账本页显示 1.8s「已保存」）；
 * - 有未保存修改时，所有关闭路径先出 footer 内 44 高「放弃这笔记录？」inline bar。
 * - teleport 仅测试/嵌入场景置 false；生产必须走 BottomSheet 默认的 Teleport 到 body。
 */
const props = withDefaults(defineProps<{ editingId?: string; refundId?: string; teleport?: boolean }>(), { teleport: true })
const router = useRouter()
const headerMonth = useHeaderMonth()
const keyboard = useVisualViewport()
const sheet = ref<InstanceType<typeof BottomSheet> | null>(null)

type SheetMode = 'edit' | 'delete-confirm'

const open = ref(true)
const mode = ref<SheetMode>('edit')
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const deleting = ref(false)
const formError = ref('')
const deleteError = ref('')
const pendingClose = ref(false)
const externalChange = ref(false)
const pendingNav = ref<{ path: string; query?: Record<string, string> } | null>(null)

const categories = ref<Category[]>([])
const type = ref<TransactionType>('expense')
const amount = ref('')
const categoryId = ref('')
const date = ref(localDate())
const time = ref('')
const project = ref('')
const note = ref('')
const createdAt = ref(0)
const importKey = ref('')
const allTransactions = ref<Transaction[]>([])
const original = ref<Transaction>()
const refunds = ref<Refund[]>([])
const refundDraft = ref<{ item?: Refund } | null>(null)
const summary = computed(() => original.value && refundSummary(original.value, refunds.value))
const refundLimit = computed(() => (summary.value?.remaining ?? 0) + (refundDraft.value?.item?.amount ?? 0))
const firstRefundDate = computed(() => refunds.value.at(-1)?.date)
let replaceAmount = false
let returnToOriginal = false
/* 打开时按真实账单计算一次；弹窗打开期间只读这份快照，关闭后下次打开再计算。 */
const rankedCategories = ref<Record<TransactionType, Category[]>>({ expense: [], income: [] })

const deleteButtonRef = ref<HTMLButtonElement | null>(null)
const cancelDeleteRef = ref<HTMLButtonElement | null>(null)

const isEditing = computed(() => Boolean(props.editingId))
const busy = computed(() => saving.value || deleting.value)
const keyboardInset = computed(() => (keyboard.keyboardOpen.value ? keyboard.keyboardHeight.value : 0));
const keyboardOffsetTop = computed(() => (keyboard.keyboardOpen.value ? keyboard.offsetTop.value : 0));

const available = computed(() => rankedCategories.value[type.value])
const projectSuggestions = computed(() => suggestProjects(allTransactions.value, project.value))
const missingCategory = computed<Category | null>(() => {
  if (!isEditing.value || !categoryId.value) return null
  if (available.value.some((item) => item.id === categoryId.value)) return null
  return categories.value.find((item) => item.id === categoryId.value) ?? null
})

const amountFen = computed(() => parseYuan(amount.value))
const amountError = computed(() => {
  if (!amount.value) return ''
  if (amountFen.value === null) return '金额格式不正确'
  if (amountFen.value === 0 && !amount.value.endsWith('.')) return '金额必须大于 0'
  if (refundDraft.value && amountFen.value > refundLimit.value) return `最多可退 ¥${formatFen(refundLimit.value)}`
  if (!refundDraft.value && summary.value && amountFen.value < summary.value.refunded) return '原金额不能低于累计退款'
  return ''
})
const dateError = computed(() => {
  if (!date.value) return '请选择日期'
  if (date.value > localDate()) return '不能记录未来日期'
  if (refundDraft.value && original.value && date.value < original.value.date) return '退款日期不能早于原账单日期'
  if (!refundDraft.value && firstRefundDate.value && date.value > firstRefundDate.value) return '账单日期不能晚于首次退款日期'
  return ''
})
const timeError = computed(() => (time.value && !isValidLocalTime(time.value) ? '时间格式应为 HH:mm' : ''))
const projectError = computed(() => {
  const value = project.value.trim()
  if (value.length > 60) return '项目名称不能超过 60 个字符'
  return ''
})
const canSave = computed(() => {
  if (!open.value || loading.value || Boolean(loadError.value) || busy.value || amountError.value) return false
  return isValidAmountFen(amountFen.value) && Boolean(categoryId.value) && !dateError.value && !timeError.value && !projectError.value
})
const saveLabel = computed(() => {
  if (saving.value) return '保存中…'
  if (refundDraft.value) return refundDraft.value.item ? '保存退款修改' : '确认退款'
  return isEditing.value ? '保存修改' : '保存账单'
})
const sheetTitle = computed(() => {
  if (mode.value === 'delete-confirm') return refundDraft.value ? '删除退款' : '删除账单'
  if (refundDraft.value) return refundDraft.value.item ? '编辑退款' : '记录退款'
  return isEditing.value ? '编辑账单' : '记一笔'
})

const categoryName = computed(() => {
  const found = categories.value.find((item) => item.id === categoryId.value)
  return found?.name ?? missingCategory.value?.name ?? '未分类'
})
const deleteSummary = computed(() => ({
  amount: `¥${formatFen(refundDraft.value?.item?.amount ?? original.value?.amount ?? 0)}`,
  category: categories.value.find(item => item.id === original.value?.categoryId)?.name ?? '未分类',
  date: refundDraft.value?.item?.date ?? original.value?.date,
}));

/* ---- 未保存修改判定：与加载完成时的快照逐字段比较 ---- */
interface DraftSnapshot { type: TransactionType; amount: string; categoryId: string; date: string; time: string; project: string; note: string }
const initialDraft = ref<DraftSnapshot | null>(null)
const currentDraft = computed<DraftSnapshot>(() => ({
  type: type.value,
  amount: amount.value,
  categoryId: categoryId.value,
  date: date.value,
  time: time.value,
  project: project.value,
  note: note.value,
}));
const isDirty = computed(() => {
  const initial = initialDraft.value
  if (!initial) return amount.value.trim().length > 0 || note.value.trim().length > 0;
  return JSON.stringify(initial) !== JSON.stringify(currentDraft.value)
});

function markExternalChange(event: LedgerSyncEvent) {
  if (busy.value || !open.value) return
  if (isDirty.value || event.kind === 'update-request') {
    externalChange.value = true
    return
  }
  void load()
}

function reloadAfterExternalChange() {
  externalChange.value = false
  formError.value = ''
  deleteError.value = ''
  void load()
}

function reportSaveError(message: string) {
  if (/已变更|无法可靠核对/.test(message)) externalChange.value = true
  formError.value = friendlyError(message, '保存')
}

async function checkCurrentRecord() {
  if (document.visibilityState !== 'visible' || !open.value || loading.value || busy.value) return
  if (!isEditing.value) {
    if (!isDirty.value) void load()
    return
  }
  const current = await ledgerRepository.get(props.editingId as string)
  if (!current) {
    externalChange.value = true
    return
  }
  try {
    if (!original.value || !recordsEqual(current, original.value)) externalChange.value = true
    else if (!isDirty.value) void load()
  } catch {
    externalChange.value = true
  }
}

function snapshotDraft() {
  initialDraft.value = { ...currentDraft.value }
}

function firstCategoryId(nextType: TransactionType): string {
  return categories.value.find((item) => item.type === nextType && item.isActive)?.id ?? ''
}

function friendlyError(message: string, action: '保存' | '删除'): string {
  if (/quota/i.test(message)) return '存储空间不足，请清理浏览器数据后重试'
  if (/readonly|read-only/i.test(message)) return '数据库只读，请关闭其它标签页后重试'
  return message ? `${action}失败：${message}` : `${action}失败，请稍后重试`
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    if (props.refundId && !isEditing.value) {
      loadError.value = '退款缺少关联的原账单'
      return
    }
    const [categoryRows, historyRows] = await Promise.all([ledgerRepository.categories(), ledgerRepository.list()])
    // 自定义分类的 UUID 可能排在内置 ID 前面，首选分类仍按分类顺序确定。
    categories.value = [...categoryRows].sort((a, b) => a.sortOrder - b.sortOrder)
    allTransactions.value = historyRows
    rankedCategories.value = buildCategoryRankings(historyRows, categoryRows, localDate())
    if (isEditing.value) {
      const row = await ledgerRepository.get(props.editingId as string)
      if (!row) {
        loadError.value = '账单不存在或已被删除'
        return
      }
      original.value = row
      if (row.type === 'expense') {
        const history = await refundRepository.forTransaction(row.id)
        refunds.value = history.sort((a, b) => b.date.localeCompare(a.date)
          || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt - a.createdAt)
      }
      fillOriginal()
      if (props.refundId) {
        const item = refunds.value.find(record => record.id === props.refundId)
        if (!item) { loadError.value = '退款记录不存在或已被删除'; return }
        startRefund(item)
      }
    } else {
      categoryId.value = firstCategoryId(type.value)
      date.value = localDate()
      time.value = localTime()
      project.value = ''
      note.value = ''
      importKey.value = ''
    }
    snapshotDraft()
  } catch (error) {
    console.error(error)
    loadError.value = '账本暂时读不出来，请稍后重试'
  } finally {
    loading.value = false
  }
}

function fillOriginal() {
  const row = original.value
  if (!row) return
  refundDraft.value = null
  replaceAmount = false
  formError.value = ''
  createdAt.value = row.createdAt
  type.value = row.type
  amount.value = formatFenInput(row.amount)
  categoryId.value = row.categoryId
  date.value = row.date
  time.value = row.time ?? ''
  project.value = row.project ?? ''
  note.value = row.note
  importKey.value = row.importKey ?? ''
  snapshotDraft()
}

function fillRemaining() {
  amount.value = formatFenInput(refundLimit.value)
  replaceAmount = true
}

function startRefund(item?: Refund) {
  if (busy.value || pendingClose.value || isDirty.value || original.value?.type !== 'expense') return
  refundDraft.value = { item }
  formError.value = ''
  if (item) amount.value = formatFenInput(item.amount)
  else fillRemaining()
  date.value = item?.date ?? localDate()
  time.value = item ? item.time ?? '' : localTime()
  note.value = item?.note ?? ''
  snapshotDraft()
}

function showOriginal() {
  if (busy.value) return
  if (isDirty.value) {
    returnToOriginal = true
    pendingClose.value = true
  } else fillOriginal()
}

function pressKey(key: string) {
  if (busy.value) return
  amount.value = applyAmountKey(replaceAmount && key !== 'del' ? '' : amount.value, key)
  replaceAmount = false
}

function onTypeChange(next: TransactionType) {
  if (busy.value || next === type.value || refunds.value.length || refundDraft.value) return
  type.value = next
  categoryId.value = firstCategoryId(next)
}

async function save() {
  if (busy.value || !canSave.value) return
  if (refundDraft.value && original.value) {
    saving.value = true
    formError.value = ''
    try {
      const refundInput = {
        id: refundDraft.value.item?.id, transactionId: original.value.id,
        amount: amountFen.value as number, date: date.value, time: time.value,
        note: note.value,
      }
      if (refundDraft.value.item) await refundRepository.save(refundInput, refundDraft.value.item)
      else await refundRepository.save(refundInput)
      headerMonth?.set(monthKey(date.value))
      pendingNav.value = { path: '/', query: { saved: '1' } }
      closeSheet()
    } catch (error) {
      reportSaveError(error instanceof Error ? error.message : '')
    } finally {
      saving.value = false
    }
    return
  }
  await saveRecord(
    {
      editingId: props.editingId ?? '',
      type: type.value,
      amount: amountFen.value as number,
      categoryId: categoryId.value,
      date: date.value,
      time: time.value || undefined,
      project: project.value.trim() || undefined,
      note: note.value,
      createdAt: createdAt.value,
      importKey: importKey.value || undefined,
      original: original.value,
    },
    {
      createId,
      save: ledgerRepository.save,
      navigate: () => {
        pendingNav.value = { path: '/', query: { saved: '1' } }
        closeSheet()
      },
      setSaving: (value) => { saving.value = value },
      setError: reportSaveError,
    },
  );
}

function enterDeleteMode() {
  if (busy.value || !isEditing.value || pendingClose.value) return
  if (!refundDraft.value && refunds.value.length) {
    formError.value = '请先在退款明细中删除关联的退款记录'
    return
  }
  deleteError.value = ''
  mode.value = 'delete-confirm'
  void nextTick(() => cancelDeleteRef.value?.focus())
}

function cancelDeleteMode() {
  if (deleting.value) return
  mode.value = 'edit'
  deleteError.value = ''
  void nextTick(() => deleteButtonRef.value?.focus())
}

async function confirmDelete() {
  if (!open.value || deleting.value || !props.editingId) return
  const refund = refundDraft.value?.item
  if (refundDraft.value && !refund) return
  const ok = await deleteRecord(refund?.id ?? props.editingId, {
    remove: (id, expected) => refund
      ? refundRepository.remove(id, expected as Refund | undefined)
      : ledgerRepository.remove(id, expected as Transaction | undefined),
    navigate: () => {
      pendingNav.value = { path: '/' }
      closeSheet()
    },
    setDeleting: (value) => { deleting.value = value },
    setError: (message) => { deleteError.value = friendlyError(message, '删除') },
  }, refund ?? original.value);
  if (!ok) return
}

function closeSheet() {
  if (!open.value) return
  pendingClose.value = false
  open.value = false
}

/* ---- 关闭请求：删除确认态先回编辑；有草稿先出「放弃」bar ---- */
function onCloseRequest() {
  if (busy.value) return
  if (mode.value === 'delete-confirm') {
    cancelDeleteMode()
    return
  }
  if (isDirty.value) {
    pendingClose.value = true
    return
  }
  closeSheet()
}

function continueEditing() {
  pendingClose.value = false
  returnToOriginal = false
}

function discardDraft() {
  pendingClose.value = false
  if (returnToOriginal) {
    returnToOriginal = false
    fillOriginal()
    return
  }
  closeSheet()
}

function onClosed() {
  const target = pendingNav.value ?? { path: '/' }
  pendingNav.value = null;
  // 已被浏览器返回等外部导航带走时不再 push，避免多压一条历史记录
  if (!router.currentRoute.value.meta.overlay) return
  void router.push(target)
}

/** RecordView 的离场守卫调用：返回 false 表示已拦下（并弹出放弃确认）。 */
function canLeaveRoute(): boolean {
  if (busy.value) return false
  if (!open.value) return true
  if (mode.value === 'delete-confirm') {
    cancelDeleteMode()
    return false
  }
  if (!isDirty.value) return true
  pendingClose.value = true
  return false
}

defineExpose({ canLeaveRoute })

watch(refundDraft, () => sheet.value?.focusStart(), { flush: 'post' })
watch(formError, message => {
  if (message) sheet.value?.focusStart()
}, { flush: 'post' })

/* iOS 键盘会逐帧缩小 visualViewport：不能只在布尔值翻转时滚一次，
 * 每次键盘 inset 变化（nextTick 等 Sheet 完成收缩）后都要把活动输入框拉回滚动视野。 */
watch(keyboardInset, (inset) => {
  if (!keyboard.keyboardOpen.value || inset <= 0) return
  void nextTick(() => {
    const active = document.activeElement
    if (
      active instanceof HTMLElement &&
      active.matches('input, textarea, select, [contenteditable="true"]') &&
      active.closest('.cl-sheet-body')
    ) {
      active.scrollIntoView?.({ block: 'center' })
    }
  })
});

let stopSync: (() => void) | undefined
let stopDraftGuard: (() => void) | undefined
onMounted(() => {
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') markExternalChange(event)
  })
  stopDraftGuard = registerDraftGuard({
    isDirty: () => isDirty.value,
    onExternalChange: markExternalChange,
  })
  document.addEventListener('visibilitychange', checkCurrentRecord)
  window.addEventListener('pageshow', checkCurrentRecord)
  void load()
})
onUnmounted(() => {
  stopSync?.()
  stopDraftGuard?.()
  document.removeEventListener('visibilitychange', checkCurrentRecord)
  window.removeEventListener('pageshow', checkCurrentRecord)
})
</script>

<template>
  <BottomSheet
    ref="sheet"
    :open="open"
    :title="sheetTitle"
    variant="form"
    :busy="busy"
    :keyboard-inset="keyboardInset"
    :keyboard-offset-top="keyboardOffsetTop"
    :teleport="teleport"
    @close="onCloseRequest"
    @closed="onClosed"
  >
    <template #actions>
      <button
        v-if="isEditing && !loading && !loadError && mode === 'edit' && (!refundDraft || refundDraft.item)"
        ref="deleteButtonRef"
        class="cl-sheet-delete"
        type="button"
        :aria-label="refundDraft ? '删除这笔退款' : '删除这笔账单'"
        :disabled="busy"
        @click="enterDeleteMode"
      >删除</button>
    </template>

    <!-- 删除确认态：同一个 Sheet 内切换，不新建第二个 Sheet -->
    <div v-if="mode === 'delete-confirm'" class="cl-delete-confirm">
      <span class="cl-delete-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 7h16" />
          <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
          <path d="M6.5 7l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12" />
          <path d="M10 11v6M14 11v6" />
        </svg>
      </span>
      <p class="cl-delete-lead">{{ refundDraft ? '确定删除这笔退款吗？' : '确定删除这笔账单吗？' }}</p>
      <dl class="cl-delete-summary">
        <div><dt>金额</dt><dd class="cl-money">{{ deleteSummary.amount }}</dd></div>
        <div><dt>分类</dt><dd>{{ deleteSummary.category }}</dd></div>
        <div><dt>日期</dt><dd>{{ deleteSummary.date }}</dd></div>
      </dl>
      <p class="cl-delete-warning">{{ refundDraft ? '原账单将保留，剩余可退金额会重新计算。' : '' }}删除后无法恢复。</p>
      <p v-if="deleteError" class="cl-form-error" role="alert">{{ deleteError }}</p>
    </div>

    <template v-else>
      <p v-if="formError" class="cl-inline-error cl-form-banner" role="alert">{{ formError }}</p>

      <div v-if="loading" class="cl-sheet-skeleton" aria-busy="true" aria-label="账单载入中">
        <span class="cl-skeleton cl-skeleton--hero" />
        <span class="cl-skeleton cl-skeleton--row" />
        <span class="cl-skeleton cl-skeleton--row" />
      </div>

      <div v-else-if="loadError" class="cl-sheet-error" role="alert">
        <p>{{ loadError }}</p>
      </div>

      <RecordFormFields
        v-else
        :key="refundDraft ? 'refund' : 'record'"
        :refund-min-date="refundDraft ? original?.date : undefined"
        :lock-expense="refunds.length > 0"
        :type="type"
        :amount="amount"
        :amount-error="amountError"
        :categories="available"
        :category-id="categoryId"
        :missing-category="missingCategory"
        :date="date"
        :date-error="dateError"
        :time="time"
        :time-error="timeError"
        :project="project"
        :project-error="projectError"
        :project-suggestions="projectSuggestions"
        :note="note"
        :disabled="busy"
        @update:type="onTypeChange"
        @update:category-id="categoryId = $event"
        @update:date="date = $event"
        @update:time="time = $event"
        @update:project="project = $event"
        @update:note="note = $event"
      >
        <template #refund>
          <RefundPanel
            v-if="original?.type === 'expense' && type === 'expense' && summary"
            :original="original" :category="categoryName" :refunds="refunds" :summary="summary"
            :refunding="Boolean(refundDraft)" :editing="refundDraft?.item" :limit="refundLimit"
            :busy="busy || pendingClose" :dirty="isDirty"
            @start="startRefund" @fill="fillRemaining" @original="showOriginal"
          />
        </template>
      </RecordFormFields>
    </template>

    <template #footer>
      <div v-if="externalChange" class="cl-discard-bar cl-external-change" role="alert">
        <span>其他页面已更新账本，当前草稿可能已过期。</span>
        <button type="button" class="cl-discard-keep" @click="externalChange = false">继续编辑</button>
        <button type="button" class="cl-discard-confirm" @click="reloadAfterExternalChange">放弃并重新加载</button>
      </div>
      <!-- 有未保存修改时的放弃确认条（44 高 inline bar，不是嵌套 Sheet） -->
      <div v-else-if="pendingClose" class="cl-discard-bar" role="alert">
        <span>{{ refundDraft ? '放弃退款修改？' : '放弃这笔记录？' }}</span>
        <button type="button" class="cl-discard-keep" @click="continueEditing">继续编辑</button>
        <button type="button" class="cl-discard-confirm" @click="discardDraft">放弃</button>
      </div>

      <template v-else-if="mode === 'delete-confirm'">
        <div class="cl-confirm-actions">
          <button ref="cancelDeleteRef" type="button" class="cl-button cl-button--ghost" :disabled="deleting" @click="cancelDeleteMode">取消</button>
          <button type="button" class="cl-button cl-button--danger" :disabled="deleting" @click="confirmDelete">
            {{ deleting ? '删除中…' : '确认删除' }}
          </button>
        </div>
      </template>

      <template v-else-if="loadError">
        <button type="button" class="cl-button cl-button--primary" @click="closeSheet">返回账本</button>
      </template>

      <template v-else>
        <NumberPad v-show="!keyboard.keyboardOpen.value" :disabled="busy" @key="pressKey" />
        <button type="button" class="cl-button cl-button--primary cl-save-button" :disabled="!canSave || busy" @click="save">
          {{ saveLabel }}
        </button>
      </template>
    </template>
  </BottomSheet>
</template>

<style scoped>
.cl-form-banner {
  margin-bottom: var(--cl-space-3);
}

/* 头部右侧删除：44×44 命中区 */
.cl-sheet-delete {
  display: inline-flex;
  align-items: center;
  /* 文字贴右：与左侧「取消」的文字左沿形成 20px 对称内缩，而不是在 44px 命中区里居中 */
  justify-content: flex-end;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  margin-inline-end: calc(var(--cl-space-1) * -1);
  border-radius: var(--cl-radius-sm);
  color: var(--cl-danger);
  font-size: var(--cl-fs-body);
  line-height: var(--cl-lh-body);
  font-weight: var(--cl-weight-medium);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
} 

.cl-sheet-delete:active {
  background: var(--cl-danger-soft);
}

.cl-sheet-skeleton {
  display: grid;
  gap: var(--cl-space-3);
}

.cl-sheet-error p {
  margin: 0;
  color: var(--cl-text-2);
  font-size: var(--cl-fs-body);
  line-height: var(--cl-lh-body);
}

/* 删除确认态：危险图标 + 居中标题 + inset 摘要列表 */
.cl-delete-confirm {
  display: grid;
  justify-items: center;
  gap: var(--cl-space-4);
  padding-block: var(--cl-space-3);
  text-align: center;
}

.cl-delete-icon {
  display: grid;
  place-items: center;
  inline-size: 48px;
  block-size: 48px;
  border-radius: var(--cl-radius-pill);
  background: var(--cl-danger-soft);
  color: var(--cl-danger);
}

.cl-delete-lead {
  margin: 0;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-title-3);
  line-height: var(--cl-lh-title-3);
  font-weight: var(--cl-weight-semibold);
}

.cl-delete-summary {
  inline-size: 100%;
  margin: 0;
  padding: 0 var(--cl-space-4);
  border-radius: var(--cl-radius-md);
  background: var(--cl-fill-1);
  text-align: start;
}

.cl-delete-summary div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-3);
  min-height: 48px;
}

.cl-delete-summary div + div {
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}

.cl-delete-summary dt {
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}

.cl-delete-summary dd {
  margin: 0;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-medium);
  font-variant-numeric: var(--cl-num-variant);
}

.cl-delete-warning {
  margin: 0;
  color: var(--cl-danger);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}

.cl-confirm-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--cl-space-2);
}

.cl-confirm-actions .cl-button {
  width: 100%;
}

/* 放弃确认条：footer 内 44 高 inline bar */
.cl-discard-bar {
  display: flex;
  align-items: center;
  gap: var(--cl-space-2);
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-3);
  border-radius: var(--cl-radius-sm);
  background: var(--cl-warn-soft);
  color: var(--cl-text-1);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}

.cl-discard-bar span {
  flex: 1 1 auto;
}

.cl-discard-keep,
.cl-discard-confirm {
  flex: none;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  padding-inline: var(--cl-space-2);
  border-radius: var(--cl-radius-xs);
  font-size: var(--cl-fs-footnote);
  font-weight: var(--cl-weight-medium);
}

.cl-discard-confirm {
  color: var(--cl-danger);
}

.cl-save-button {
  width: 100%;
  /* 主操作按钮用 17pt 字阶，和 iOS 大面积 CTA 的排版一致 */
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
}

/* 桌面端：确认态摘要也不铺满 640px */
@media (min-width: 640px) {
  .cl-delete-confirm {
    max-inline-size: 440px;
    margin-inline: auto;
  }
}
</style>
