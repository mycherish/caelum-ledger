<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BottomSheet from './BottomSheet.vue'
import RecordFormFields from './RecordFormFields.vue'
import RefundPanel from './RefundPanel.vue'
import { useShortcut, reached, slide, useDrag } from '../composables/useLedgerGestures'
import { newEntryDate, useLedgerSession } from '../composables/useLedgerSession'
import type { RecordGestureRequest } from '../composables/useRecordGesture'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import { useVisualViewport } from '../composables/useVisualViewport'
import { isValidLocalTime, localDate, localTime, monthKey } from '../domain/date'
import { createId } from '../domain/id'
import { formatFen, formatFenInput, isValidAmountFen, parseYuan } from '../domain/money'
import { ledgerRepository } from '../repositories/ledger'
import { refundRepository } from '../repositories/refund'
import { refundSummary } from '../domain/refund'
import { unlockRecordAudio, playRecordSound } from '../services/record-sound'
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
const props = withDefaults(defineProps<{ editingId?: string; refundId?: string; teleport?: boolean; latent?: boolean }>(), { teleport: true, latent: false })
const emit = defineEmits<{ closed: [] }>()
const router = useRouter()
const headerMonth = useHeaderMonth()
const session = useLedgerSession()
const keyboard = useVisualViewport()
const sheet = ref<InstanceType<typeof BottomSheet> | null>(null)
const formFields = ref<InstanceType<typeof RecordFormFields> | null>(null)
let hasAutoFocusedAmount = false
/* 手势板异步回填“编辑退款”时，refundDraft 首次生成不是为了把焦点抢回 panel。 */
let skipNextRefundFocus = false
/* latent=true 时由 App 常驻持有（closed 期间金额表单已在 DOM），由真实 click 调用 openFromGesture。
 * gestureEditingId=null 表示走普通 /record 路由板；空串表示新手势打开（不要回落到 props）。 */
const gestureSession = ref(false)
const gestureEditingId = ref<string | null>(null)
const gestureRefundId = ref<string | null>(null)
const activeEditingId = computed(() => gestureEditingId.value ?? props.editingId ?? '')
const activeRefundId = computed(() => gestureRefundId.value ?? props.refundId ?? '')

type SheetMode = 'edit' | 'delete-confirm'

const open = ref(!props.latent)
const mode = ref<SheetMode>('edit')
const loading = ref(!props.latent)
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
const time = ref(localTime())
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
let returnToOriginal = false
/* 打开时按真实账单计算一次；弹窗打开期间只读这份快照，关闭后下次打开再计算。 */
const rankedCategories = ref<Record<TransactionType, Category[]>>({ expense: [], income: [] })

const deleteButtonRef = ref<HTMLButtonElement | null>(null)
const cancelDeleteRef = ref<HTMLButtonElement | null>(null)

const isEditing = computed(() => Boolean(activeEditingId.value))
/* latent 板从 closed 到手势打开的第一次渲染也必须用同一个 key；否则 Vue 会换掉已聚焦的金额 input。 */
const formKey = computed(() => gestureSession.value || props.latent ? 'gesture' : refundDraft.value ? 'refund' : 'record')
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
const saved = ref(false)
const saveLabel = computed(() => {
  if (saved.value) return '✓ 已保存'
  if (saving.value) return '保存中…'
  if (refundDraft.value) return refundDraft.value.item ? '保存退款修改' : '确认退款'
  if (headerMonth && date.value && monthKey(date.value) !== headerMonth.month.value) {
    return `保存到 ${date.value.replaceAll('-', '.')}`
  }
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
/* 手势打开的首次异步回填只合并数据，不把用户抢先输入的内容当成初始快照或覆盖掉。 */
let gestureHydrated = false
let gesturePreload: DraftSnapshot | null = null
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
  const current = await ledgerRepository.get(activeEditingId.value)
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

function isActiveCategory(id: string, nextType: TransactionType): boolean {
  return categories.value.some((item) => item.id === id && item.type === nextType && item.isActive)
}

function draftFromRow(row: Transaction): DraftSnapshot {
  return {
    type: row.type,
    amount: formatFenInput(row.amount),
    categoryId: row.categoryId,
    date: row.date,
    time: row.time ?? '',
    project: row.project ?? '',
    note: row.note,
  }
}

function draftFromRefund(row: Transaction, item: Refund): DraftSnapshot {
  return {
    ...draftFromRow(row),
    amount: formatFenInput(item.amount),
    date: item.date,
    time: item.time ?? '',
    note: item.note,
  }
}

/** 编辑/退款编辑首次手势回填：未改动的字段取原账单（比较打开前的空表单），用户抢先改过的字段保留。 */
function hydrateEditingGesture(row: Transaction, refundItem?: Refund) {
  const target = refundItem ? draftFromRefund(row, refundItem) : draftFromRow(row)
  const incoming = gesturePreload ?? { ...currentDraft.value }
  const current = { ...currentDraft.value }
  let nextType = target.type
  if (current.type !== incoming.type) {
    // 与原账单同类型，或原账单可改类型且没有关联退款时，保留用户在加载期间的切换。
    if (current.type === target.type || (!refundItem && refunds.value.length === 0)) nextType = current.type
  }
  let nextCategory = target.categoryId
  if (current.categoryId !== incoming.categoryId && isActiveCategory(current.categoryId, nextType)) {
    nextCategory = current.categoryId
  } else if (nextType !== target.type && !isActiveCategory(nextCategory, nextType)) {
    nextCategory = firstCategoryId(nextType)
  }
  refundDraft.value = refundItem ? { item: refundItem } : null
  if (refundItem) skipNextRefundFocus = true
  formError.value = ''
  createdAt.value = row.createdAt
  importKey.value = row.importKey ?? ''
  type.value = nextType
  amount.value = current.amount !== incoming.amount ? current.amount : target.amount
  categoryId.value = nextCategory
  date.value = current.date !== incoming.date ? current.date : target.date
  time.value = current.time !== incoming.time ? current.time : target.time
  project.value = current.project !== incoming.project ? current.project : target.project
  note.value = current.note !== incoming.note ? current.note : target.note
  initialDraft.value = { ...target }
  gestureHydrated = true
}

function friendlyError(message: string, action: '保存' | '删除'): string {
  if (/quota/i.test(message)) return '存储空间不足，请清理浏览器数据后重试'
  if (/readonly|read-only/i.test(message)) return '数据库只读，请关闭其它标签页后重试'
  return message ? `${action}失败：${message}` : `${action}失败，请稍后重试`
}

let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  let hydratedGestureThisLoad = false
  loading.value = true
  loadError.value = ''
  try {
    if (activeRefundId.value && !isEditing.value) {
      loadError.value = '退款缺少关联的原账单'
      return
    }
    const [categoryRows, historyRows] = await Promise.all([ledgerRepository.categories(), ledgerRepository.list()])
    if (seq !== loadSeq) return
    // 自定义分类的 UUID 可能排在内置 ID 前面，首选分类仍按分类顺序确定。
    categories.value = [...categoryRows].sort((a, b) => a.sortOrder - b.sortOrder)
    allTransactions.value = historyRows
    rankedCategories.value = buildCategoryRankings(historyRows, categoryRows, localDate())
    if (isEditing.value) {
      const row = await ledgerRepository.get(activeEditingId.value)
      if (seq !== loadSeq) return
      if (!row) {
        loadError.value = '账单不存在或已被删除'
        return
      }
      original.value = row
      if (row.type === 'expense') {
        const history = await refundRepository.forTransaction(row.id)
        if (seq !== loadSeq) return
        refunds.value = history.sort((a, b) => b.date.localeCompare(a.date)
          || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt - a.createdAt)
      }
      const refundItem = activeRefundId.value ? refunds.value.find(record => record.id === activeRefundId.value) : undefined
      if (activeRefundId.value && !refundItem) { loadError.value = '退款记录不存在或已被删除'; return }
      if (gestureSession.value && !gestureHydrated) {
        hydrateEditingGesture(row, refundItem)
        hydratedGestureThisLoad = true
      } else {
        fillOriginal()
        if (refundItem) {
          if (gestureSession.value) skipNextRefundFocus = true
          startRefund(refundItem)
        }
      }
    } else if (gestureSession.value) {
      // openFromGesture 已在同步调用栈里初始化并 focus；异步数据只补分类，不覆盖用户刚开始输入的内容。
      if (!gestureHydrated) {
        const preload = gesturePreload ?? { ...currentDraft.value }
        const baselineCategory = isActiveCategory(preload.categoryId, preload.type) ? preload.categoryId : firstCategoryId(preload.type)
        initialDraft.value = { ...preload, categoryId: baselineCategory }
        gestureHydrated = true
        hydratedGestureThisLoad = true
      }
      if (!isActiveCategory(categoryId.value, type.value)) categoryId.value = firstCategoryId(type.value)
    } else {
      categoryId.value = firstCategoryId(type.value)
      date.value = localDate()
      time.value = localTime()
      project.value = ''
      note.value = ''
      importKey.value = ''
    }
    if (!hydratedGestureThisLoad) snapshotDraft()
  } catch (error) {
    if (seq !== loadSeq) return
    console.error(error)
    loadError.value = '账本暂时读不出来，请稍后重试'
  } finally {
    if (seq === loadSeq) {
      loading.value = false
      if (!hasAutoFocusedAmount && open.value && !loadError.value && mode.value === 'edit') {
        /* 只有普通 /record 路由板（没有首页 click 手势）才走数据完成后的 focus 兜底。
         * 手势板已在 click 同步调用栈里设置 hasAutoFocusedAmount；这里不重复抢焦点，也不把它当作 iOS 键盘唤起证据。 */
        void nextTick(() => {
          if (hasAutoFocusedAmount || !open.value || loading.value || loadError.value || mode.value !== 'edit') return
          if (formFields.value?.focusAmount({ preventScroll: true })) hasAutoFocusedAmount = true
        })
      }
    }
  }
}

function resetForGesture(options: RecordGestureRequest) {
  gestureSession.value = true
  gestureEditingId.value = options.editingId ?? ''
  gestureRefundId.value = options.refundId ?? ''
  mode.value = 'edit'
  pendingClose.value = false
  pendingNav.value = null
  returnToOriginal = false
  saving.value = false
  deleting.value = false
  formError.value = ''
  deleteError.value = ''
  externalChange.value = false
  loadError.value = ''
  original.value = undefined
  refunds.value = []
  refundDraft.value = null
  createdAt.value = 0
  importKey.value = ''
  type.value = 'expense'
  amount.value = ''
  categoryId.value = firstCategoryId('expense')
  date.value = newEntryDate(options.editingId ? '' : options.initialDate ?? '')
  time.value = localTime()
  project.value = ''
  note.value = ''
  formFields.value?.resetForOpen()
  gestureHydrated = false
  gesturePreload = { ...currentDraft.value }
  initialDraft.value = { ...gesturePreload }
  hasAutoFocusedAmount = false
  skipNextRefundFocus = false
}

/**
 * Phase 2.1.3：App 的常驻 RecordSheet 的手势打开入口。
 * 必须在点击 FAB / 记一笔 / 账单行的事件同步调用栈里直接调用，禁止 await、nextTick、setTimeout：
 *   1) 此刻金额 input 早已在 DOM（latent 关闭阶段也渲染），不需要等 loading；
 *   2) dialog.showModal() 同步进入 top layer；
 *   3) input.focus() 同步执行，保留 iOS 的 user gesture 上下文；
 *   4) 之后才发起异步 load()，只增量填充分类/回填，不替换 input、不再次 focus。
 */
function openFromGesture(options: RecordGestureRequest = {}): boolean {
  if (open.value || busy.value) return false
  resetForGesture(options)
  open.value = true
  const shown = sheet.value?.openFromGesture() ?? false
  if (!shown) {
    open.value = false
    return false
  }
  if (formFields.value?.focusAmount({ preventScroll: true })) hasAutoFocusedAmount = true
  void load()
  return true
}

function fillOriginal() {
  const row = original.value
  if (!row) return
  refundDraft.value = null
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

function onTypeChange(next: TransactionType) {
  if (busy.value || next === type.value || refunds.value.length || refundDraft.value) return
  type.value = next
  categoryId.value = firstCategoryId(next)
}

function confirmSaved(rowKey: string) {
  session.savedRow.value = rowKey
  headerMonth?.set(monthKey(date.value))
  saved.value = true
  playRecordSound('save')
  pendingNav.value = { path: '/', query: { saved: '1' } }
  closeSheet()
}

async function save() {
  if (busy.value || !canSave.value) return
  unlockRecordAudio()
  if (refundDraft.value && original.value) {
    saving.value = true
    formError.value = ''
    try {
      const refundInput = {
        id: refundDraft.value.item?.id, transactionId: original.value.id,
        amount: amountFen.value as number, date: date.value, time: time.value,
        note: note.value,
      }
      const id = refundDraft.value.item
        ? await refundRepository.save(refundInput, refundDraft.value.item)
        : await refundRepository.save(refundInput)
      confirmSaved(`refund:${id}`)
    } catch (error) {
      reportSaveError(error instanceof Error ? error.message : '')
    } finally {
      saving.value = false
    }
    return
  }
  await saveRecord(
    {
      editingId: activeEditingId.value,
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
      navigate: item => confirmSaved(`${item.type}:${item.id}`),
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
  if (!open.value || deleting.value || !activeEditingId.value) return
  const refund = refundDraft.value?.item
  if (refundDraft.value && !refund) return
  const ok = await deleteRecord(refund?.id ?? activeEditingId.value, {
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
const gestures = useShortcut('sheet')
const startPull = useDrag()
function pullDown(event: PointerEvent) {
  const handle = event.currentTarget as HTMLElement
  const panel = handle.closest<HTMLElement>('dialog.cl-sheet--record')
  if (!panel || busy.value || pendingClose.value || externalChange.value) return
  // document 的 pointerdown 会随后收键盘。当前这一划只退键盘，不叠加退出。
  const keyboard = keyboardInset.value > 0 || document.activeElement?.matches('input, textarea, select, [contenteditable]')
  const seq = loadSeq
  const motion = slide(panel, 'y', 280)
  const threshold = panel.clientHeight / 4
  startPull(event, {
    axis: 'y',
    draw(y) { if (!keyboard) motion.draw(Math.max(0, y)) },
    end(y, speed, cancelled) {
      const rebound = motion.reset()
      if (keyboard || cancelled || busy.value || !reached(y, speed, threshold, 48, .65)) return
      function request() {
        if (seq === loadSeq && open.value && !pendingClose.value && !externalChange.value) onCloseRequest()
      }
      if (isDirty.value && rebound && mode.value === 'edit') {
        rebound.addEventListener('finish', request, { once: true })
      } else request()
    },
  })
}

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
  saved.value = false
  const target = pendingNav.value ?? { path: props.latent ? session.recordFrom.value : '/' }
  pendingNav.value = null;
  // 已被浏览器返回等外部导航带走时不再 push，避免多压一条历史记录
  if (router.currentRoute.value.meta.overlay) {
    if (!target.query && props.latent && window.history.state?.back === target.path) router.back()
    else void router.replace(target)
  }
  emit('closed')
}

/** 浏览器返回/外部路由已离开 /record：常驻 Modal 只需关闭自身，不再回推路由。 */
function dismissAfterRouteLeave() {
  pendingNav.value = null
  if (open.value) closeSheet()
}

function isOpen(): boolean {
  return open.value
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

defineExpose({ canLeaveRoute, openFromGesture, dismissAfterRouteLeave, isOpen })

watch(refundDraft, () => {
  if (skipNextRefundFocus) {
    skipNextRefundFocus = false
    return
  }
  sheet.value?.focusStart()
}, { flush: 'post' })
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
/* 点击表单之外的非输入区域（标题、遮罩、页脚空白）也收起系统键盘；保存按钮与项目推荐胶囊内保持焦点稳定，避免键盘收起导致按钮在点击前移位/卸载。 */
function dismissKeyboardOnOutsideTap(event: PointerEvent) {
  if (event.defaultPrevented || !event.isPrimary || !open.value) return
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !active.matches('input, textarea, select, [contenteditable="true"]')) return
  if (!active.closest('.cl-sheet--record')) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (active.id === 'cl-amount-input' && target.closest('.cl-cat-tile, .cl-segment')) return
  if (target.closest('input, textarea, select, label, .cl-cat-toggle, [contenteditable="true"], .cl-sheet-foot button, .cl-project-suggestions')) return
  active.blur()
}

onMounted(() => {
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') markExternalChange(event)
  })
  stopDraftGuard = registerDraftGuard({
    isDirty: () => open.value && isDirty.value,
    onExternalChange: markExternalChange,
  })
  document.addEventListener('visibilitychange', checkCurrentRecord)
  window.addEventListener('pageshow', checkCurrentRecord)
  document.addEventListener('pointerdown', dismissKeyboardOnOutsideTap)
  // latent 常驻板先保持空白表单在 closed dialog 中；手势打开时再同步 focus，随后才异步 load。
  if (!props.latent) void load()
})
onUnmounted(() => {
  stopSync?.()
  stopDraftGuard?.()
  document.removeEventListener('visibilitychange', checkCurrentRecord)
  window.removeEventListener('pageshow', checkCurrentRecord)
  document.removeEventListener('pointerdown', dismissKeyboardOnOutsideTap)
})
</script>

<template>
  <BottomSheet
    ref="sheet"
    :open="open"
    :title="sheetTitle"
    variant="form"
    appearance="record"
    :busy="busy"
    :keyboard-inset="keyboardInset"
    :keyboard-offset-top="keyboardOffsetTop"
    :teleport="teleport"
    @close="onCloseRequest"
    @closed="onClosed"
  >
    <template v-if="gestures && !refundDraft" #handle>
      <div class="record-grip" aria-hidden="true" @pointerdown="pullDown" />
    </template>
    <template v-if="mode === 'edit' && !refundDraft && !loadError" #center>
      <div class="cl-segment" role="group" aria-label="收支类型" @mousedown.prevent>
        <button type="button" :aria-pressed="type === 'expense'" :disabled="busy" @click="onTypeChange('expense')">支出</button>
        <button type="button" :aria-pressed="type === 'income'" :disabled="busy || refunds.length > 0" @click="onTypeChange('income')">收入</button>
      </div>
    </template>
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

      <div v-if="loading && !gestureSession" class="cl-sheet-skeleton" aria-busy="true" aria-label="账单载入中">
        <span class="cl-skeleton cl-skeleton--hero" />
        <span class="cl-skeleton cl-skeleton--row" />
        <span class="cl-skeleton cl-skeleton--row" />
      </div>

      <div v-else-if="loadError" class="cl-sheet-error" role="alert">
        <p>{{ loadError }}</p>
      </div>

      <RecordFormFields
        v-else
        :key="formKey"
        ref="formFields"
        :refund-min-date="refundDraft ? original?.date : undefined"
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
        @update:amount="amount = $event"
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
        <button type="button" class="cl-button cl-button--primary cl-save-button" :class="{ 'cl-saved': saved }" :disabled="!canSave || busy" @click="save">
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

.cl-segment {
  display: grid;
  grid-template-columns: 1fr 1fr;
  position: relative;
  isolation: isolate;
  width: min(46vw, 188px);
  justify-self: center;
  padding: 3px;
  background: var(--cl-fill-1);
  border-radius: var(--cl-radius-md);
}
.cl-segment::before {
  content: '';
  position: absolute;
  inset: 3px auto 3px 3px;
  width: calc(50% - 3px);
  background: var(--cl-surface);
  border-radius: var(--cl-radius-sm);
  box-shadow: var(--cl-shadow-control);
  transition: transform var(--cl-dur-state) var(--cl-ease-standard);
  z-index: -1;
}
.cl-segment:has(button:last-child[aria-pressed=true])::before { transform: translateX(100%); }
.cl-segment button {
  min-height: var(--cl-hit-min);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-subhead);
  touch-action: manipulation;
}
.cl-segment button[aria-pressed=true] { color: var(--cl-accent); font-weight: var(--cl-weight-semibold); }
.cl-segment button:disabled { opacity: .55; }


.cl-save-button.cl-saved:disabled {
  opacity: 1;
  background: var(--cl-accent-fill);
  color: var(--cl-on-accent);
  animation: cl-confirm 180ms var(--cl-ease-standard);
}
@keyframes cl-confirm { from { transform: scale(.96); } to { transform: none; } }
.cl-save-button {
  width: 100%;
  min-height: calc(var(--cl-button-height) + 2px);
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: var(--cl-radius-lg);
  /* 主操作按钮用 17pt 字阶，和 iOS 大面积 CTA 的排版一致 */
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
  letter-spacing: 0.01em;
  box-shadow: var(--cl-button-shadow);
}

/* 宽幅 CTA 顶部一层柔光，让冰川青渐变更像一块圆润实体；不改按钮文字与状态逻辑 */
.cl-save-button::after {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 1px 1px auto;
  block-size: 46%;
  border-radius: var(--cl-radius-lg) var(--cl-radius-lg) var(--cl-radius-pill) var(--cl-radius-pill);
  background: linear-gradient(180deg, var(--cl-hero-sheen) 0%, transparent 100%);
  opacity: 0.42;
  pointer-events: none;
}

.cl-save-button:disabled::after {
  display: none;
}

.cl-save-button:focus-visible {
  outline: 2px solid var(--cl-accent);
  outline-offset: 3px;
}

/* 桌面端：确认态摘要也不铺满 640px */
@media (min-width: 640px) {
  .cl-delete-confirm {
    max-inline-size: 440px;
    margin-inline: auto;
  }
}
.record-grip {
  flex: none;
  display: grid;
  place-items: center;
  height: 22px;
  margin-bottom: -8px;
  touch-action: pinch-zoom;
  user-select: none;
  cursor: grab;
  z-index: 1;
}
.record-grip::after {
  content: '';
  width: 36px;
  height: 4px;
  border-radius: 4px;
  background: var(--cl-text-4);
  opacity: .48;
}
</style>
