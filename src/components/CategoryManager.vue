<script setup lang="ts">
import { liveQuery } from 'dexie'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useVisualViewport } from '../composables/useVisualViewport'
import {
  CATEGORY_NAME_LIMIT,
  CategoryNameError,
  validateCategoryName,
  isDefaultCategory,
  isV5Default,
  planV5Categories,
  type CategoryDraft,
} from '../domain/category'
import { resolveCategoryIcon } from '../domain/category-icons'
import type { Category, TransactionType } from '../domain/types'
import { ledgerRepository } from '../repositories/ledger'
import { registerDraftGuard, subscribeLedgerSync, type LedgerSyncEvent } from '../services/ledger-sync'
import BottomSheet from './BottomSheet.vue'
import CategoryIcon from './CategoryIcon.vue'
import CategoryIconPicker from './CategoryIconPicker.vue'

const emit = defineEmits<{ closed: [] }>()
const sheet = ref<InstanceType<typeof BottomSheet>>()
const { keyboardOpen, keyboardHeight, offsetTop } = useVisualViewport()
const open = ref(true)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const nameError = ref('')
const notice = ref('')
const externalChange = ref(false)
const discard = ref(false)
const type = ref<TransactionType>('expense')
const tabs = { expense: '支出', income: '收入' }
const categories = ref<Category[]>([])
const draft = ref<CategoryDraft>()
const original = ref<Category>()
const nameInput = ref<HTMLInputElement>()
const selectedIcon = computed(() => resolveCategoryIcon(draft.value?.icon))
const builtin = computed(() => !!original.value && isDefaultCategory(original.value))
const canRecover = computed(() => original.value && !original.value.isActive && isV5Default(original.value))
const title = computed(() => (draft.value ? (original.value ? '编辑分类' : '新增分类') : '分类管理'))
const conflicts = computed(() => planV5Categories(categories.value).conflicts.filter((row) => row.type === type.value))
const groups = computed(() => {
  const rows = categories.value.filter((row) => row.type === type.value).sort((a, b) => a.sortOrder - b.sortOrder)
  return [
    { label: '自定义分类', items: rows.filter((row) => !isDefaultCategory(row)) },
    { label: '默认分类', items: rows.filter((row) => isDefaultCategory(row)) },
  ].filter((group) => group.items.length)
})

function newDraft(): CategoryDraft {
  return { name: '', type: type.value, icon: 'ellipsis', isActive: true }
}
const dirty = computed(() => {
  const before = original.value ?? newDraft()
  const after = draft.value
  return !!after && (before.name !== after.name || before.icon !== after.icon || before.isActive !== after.isActive)
})

const readError = ref('')
let returnAfterRefresh = false
function finishRefresh() {
  loading.value = false
  if (returnAfterRefresh) {
    returnAfterRefresh = false
    saving.value = false
    backToList()
  }
}
let subscription: { unsubscribe(): void } | undefined
function load() {
  subscription?.unsubscribe()
  subscription = liveQuery(() => ledgerRepository.categories()).subscribe({
    next(rows) {
      categories.value = rows
      readError.value = ''
      finishRefresh()
    },
    error() {
      readError.value = '分类暂时读不出来，请重试'
      finishRefresh()
    },
  })
}
function refreshWhenVisible() {
  if (document.visibilityState === 'visible') load()
}
function handleExternalChange(event: LedgerSyncEvent) {
  void event
  if (draft.value && dirty.value) {
    externalChange.value = true
    return
  }
  if (draft.value) backToList()
  load()
}
function reloadAfterExternalChange() {
  externalChange.value = false
  backToList()
  load()
}
function continueAfterExternalChange() {
  externalChange.value = false
}
let stopSync: (() => void) | undefined
let stopDraftGuard: (() => void) | undefined
onMounted(() => {
  load()
  document.addEventListener('visibilitychange', refreshWhenVisible)
  window.addEventListener('pageshow', load)
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') handleExternalChange(event)
  })
  stopDraftGuard = registerDraftGuard({
    isDirty: () => dirty.value,
    onExternalChange: handleExternalChange,
  })
})
onUnmounted(() => {
  subscription?.unsubscribe()
  stopSync?.()
  stopDraftGuard?.()
  document.removeEventListener('visibilitychange', refreshWhenVisible)
  window.removeEventListener('pageshow', load)
})

function selectType(next: TransactionType) {
  type.value = next
  notice.value = ''
}

const continueButton = ref<HTMLButtonElement>()
const addButton = ref<HTMLButtonElement>()
const rowButtons = ref<HTMLButtonElement[]>([])
const editor = ref<HTMLFormElement>()
let lastControl = -1

function rememberFocus(event: FocusEvent) {
  const controls = editor.value?.elements
  if (controls) lastControl = Array.from(controls).indexOf(event.target as Element)
}

function resumeEditing() {
  discard.value = false
  void nextTick(() => {
    const control = editor.value?.elements.item(lastControl)
    const target = control instanceof HTMLElement ? control : nameInput.value
    target?.focus()
  })
}

function edit(item?: Category) {
  lastControl = -1
  original.value = item
  draft.value = item ? { name: item.name, type: item.type, icon: item.icon, isActive: item.isActive } : newDraft()
  notice.value = ''
  void nextTick(() => sheet.value?.focusStart())
}

function backToList() {
  const id = original.value?.id
  discard.value = false
  draft.value = undefined
  original.value = undefined
  nameError.value = ''
  error.value = ''
  externalChange.value = false
  void nextTick(() => {
    const button = rowButtons.value.find((row) => row.dataset.categoryId === id) ?? addButton.value
    if (button) button.focus()
    else sheet.value?.focusStart()
  })
}

function cancel() {
  if (saving.value) return
  if (discard.value) resumeEditing()
  else if (dirty.value) {
    discard.value = true
    void nextTick(() => continueButton.value?.focus())
  } else if (draft.value) backToList()
  else open.value = false
}

onBeforeRouteLeave(() => {
  if (!open.value) return true
  cancel()
  return false
})

watch(keyboardHeight, () => {
  if (keyboardOpen.value && nameInput.value === document.activeElement) {
    void nextTick(() => nameInput.value?.scrollIntoView?.({ block: 'center' }))
  }
})

watch(
  () => [draft.value?.name, draft.value?.isActive],
  () => {
    const item = draft.value
    if (!item || !nameError.value) return
    try {
      const peers = categories.value.filter((row) => row.type === item.type && row.id !== original.value?.id)
      validateCategoryName(peers, item, original.value)
      nameError.value = ''
    } catch (reason) {
      if (reason instanceof CategoryNameError) nameError.value = reason.message
      else throw reason
    }
  },
)

async function save() {
  if (!draft.value || saving.value || discard.value || !dirty.value) return
  saving.value = true
  nameError.value = ''
  error.value = ''
  try {
    await ledgerRepository.saveCategory({ ...draft.value }, original.value)
    notice.value = original.value ? '修改已保存' : '分类已添加'
    // 等订阅返回提交后的快照，再允许用户从列表开始下一次编辑。
    returnAfterRefresh = true
    load()
  } catch (reason) {
    load()
    if (reason instanceof CategoryNameError) nameError.value = reason.message
    else error.value = reason instanceof Error ? reason.message : '保存失败，请重试'
    saving.value = false
  }
}
</script>

<template>
  <BottomSheet
    ref="sheet"
    :open="open"
    :title="title"
    :busy="saving"
    :cancel-label="draft ? '取消' : '完成'"
    :keyboard-inset="keyboardOpen ? keyboardHeight : 0"
    :keyboard-offset-top="keyboardOpen ? offsetTop : 0"
    @close="cancel"
    @closed="emit('closed')"
  >
    <template #actions>
      <button
        v-if="!draft && !loading && !readError"
        ref="addButton"
        class="add"
        type="button"
        :aria-label="`新增${tabs[type]}分类`"
        @click="edit()"
      >
        新增
      </button>
    </template>
    <p v-if="loading" role="status">正在读取分类…</p>
    <div v-else-if="externalChange" class="cl-inline-error" role="alert">
      <span>其他页面已更新分类，当前草稿可能已过期。</span>
      <button class="cl-button cl-button--ghost" type="button" @click="continueAfterExternalChange">继续编辑</button>
      <button class="cl-button cl-button--primary" type="button" @click="reloadAfterExternalChange">放弃并重新加载</button>
    </div>
    <form v-else-if="draft" ref="editor" id="category-editor" @submit.prevent="save">
      <fieldset @focusin="rememberFocus" :disabled="saving || discard">
        <div class="identity">
          <CategoryIcon class="preview" :icon="draft.icon" />
          <div class="name">
            <label for="category-name">{{ tabs[type] }}分类名称</label>
            <input
              id="category-name"
              ref="nameInput"
              v-model="draft.name"
              :aria-invalid="!!nameError"
              :readonly="builtin"
              :placeholder="`输入 1～${CATEGORY_NAME_LIMIT} 个字符`"
              autocomplete="off"
              enterkeyhint="done"
            />
          </div>
        </div>
        <p v-if="builtin && !canRecover" class="hint">默认分类仅可更换图标</p>
        <label v-else-if="original" class="availability">
          <span>启用分类<small>停用后仍可查看历史账单</small></span>
          <input v-model="draft.isActive" type="checkbox" role="switch" aria-label="启用分类" />
        </label>
        <p v-if="original && !resolveCategoryIcon(original.icon)" class="hint legacy-icon">
          原图标「{{ original.icon }}」
        </p>
        <div class="section-heading">
          <h3>选择图标</h3>
          <span aria-live="polite">{{ selectedIcon ? `已选「${selectedIcon.label}」` : '保留原图标' }}</span>
        </div>
        <CategoryIconPicker v-model="draft.icon" />
      </fieldset>
    </form>
    <div v-else-if="readError" class="cl-inline-error" role="alert">
      {{ readError }}<button class="cl-button cl-button--ghost" type="button" @click="load">重试</button>
    </div>
    <template v-else>
      <div class="switcher" role="group" aria-label="收支类型">
        <button
          v-for="(label, key) in tabs"
          :key="key"
          type="button"
          :aria-pressed="type === key"
          @click="selectType(key)"
        >
          {{ label }}
        </button>
      </div>
      <p v-if="notice" class="notice-text" role="status">{{ notice }}</p>
      <p v-for="item in conflicts" :key="item.id" class="hint">「{{ item.name }}」的默认 ID 已被占用，已保留原分类。</p>
      <p v-if="!groups.length" class="hint">暂无{{ tabs[type] }}分类，点右上角新增</p>
      <section v-for="group in groups" :key="group.label">
        <h3>{{ group.label }}</h3>
        <div class="rows">
          <button
            v-for="item in group.items"
            :key="item.id"
            type="button"
            ref="rowButtons"
            :data-category-id="item.id"
            class="category-row"
            @click="edit(item)"
          >
            <CategoryIcon :icon="item.icon" />
            <span class="row-name">{{ item.name }}</span>
            <small v-if="!item.isActive">已停用</small>
            <span class="chevron" aria-hidden="true">›</span>
          </button>
        </div>
      </section>
    </template>
    <template v-if="draft" #footer>
      <div v-if="discard" class="confirm" role="alertdialog" aria-labelledby="discard-title">
        <p id="discard-title">放弃本次修改？</p>
        <button class="cl-button cl-button--ghost" type="button" ref="continueButton" @click="resumeEditing">
          继续编辑
        </button>
        <button class="cl-button cl-button--ghost abandon" type="button" @click="backToList">放弃</button>
      </div>
      <template v-else>
        <p v-if="error || nameError" class="save-error" role="alert">{{ error || nameError }}</p>
        <div class="save-actions">
          <CategoryIcon class="selected-icon" :icon="draft.icon" />
          <button
            type="submit"
            form="category-editor"
            class="cl-button cl-button--primary"
            :disabled="saving || !dirty"
          >
            {{ saving ? '保存中…' : '保存分类' }}
          </button>
        </div>
      </template>
    </template>
  </BottomSheet>
</template>

<style scoped>
.add,
.switcher button {
  min-height: var(--cl-hit-min);
  min-width: var(--cl-hit-min);
  font-size: var(--cl-fs-body);
  font-weight: var(--cl-weight-semibold);
  color: var(--cl-accent);
}
.switcher {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  padding: var(--cl-space-1);
  border-radius: var(--cl-radius-md);
  background: var(--cl-fill-2);
}
.switcher button {
  color: var(--cl-text-3);
  border-radius: var(--cl-radius-sm);
}
.switcher button[aria-pressed='true'] {
  background: var(--cl-surface);
  color: var(--cl-accent);
  box-shadow: var(--cl-shadow-1);
}
section {
  margin-block-start: var(--cl-space-5);
}
section h3,
.name label,
small,
.hint,
.notice-text,
.section-heading span,
.save-error {
  display: block;
  font-size: var(--cl-fs-footnote);
  color: var(--cl-text-3);
  font-weight: var(--cl-weight-medium);
  overflow-wrap: anywhere;
}
.hint,
.notice-text {
  margin-block-start: var(--cl-space-3);
}
.notice-text {
  color: var(--cl-accent);
}
.rows {
  margin-block-start: var(--cl-space-2);
  background: var(--cl-surface);
  border: var(--cl-hairline) solid var(--cl-line);
  border-radius: var(--cl-radius-md);
  overflow: hidden;
}
.category-row,
.availability,
.identity,
.section-heading,
.confirm {
  display: flex;
  align-items: center;
  gap: var(--cl-space-3);
  justify-content: space-between;
}
.category-row {
  inline-size: 100%;
  padding: var(--cl-space-3) var(--cl-space-4);
  text-align: start;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
}
.category-row:active {
  background: var(--cl-fill-1);
}
.category-row:focus-visible {
  outline-offset: -2px;
}
.category-row + .category-row {
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}
.category-row small {
  flex: none;
}
.row-name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.chevron {
  font-size: var(--cl-fs-title-3);
  color: var(--cl-text-3);
}
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}
.identity {
  padding-block: var(--cl-space-2);
}
.preview {
  inline-size: var(--cl-row-height);
  block-size: var(--cl-row-height);
  font-size: var(--cl-fs-title-1);
  border-radius: var(--cl-radius-md);
}
.name {
  flex: 1;
  min-inline-size: 0;
}
.name input {
  margin-block-start: var(--cl-space-1);
  width: 100%;
  min-height: var(--cl-hit-min);
  padding-inline: var(--cl-space-3);
  font-size: var(--cl-fs-body);
  border: var(--cl-hairline) solid var(--cl-line-strong);
  border-radius: var(--cl-radius-sm);
  background: var(--cl-surface);
  color: var(--cl-text-1);
}
.name input:read-only {
  background: var(--cl-fill-1);
  border-color: transparent;
}
.availability {
  cursor: pointer;
  min-height: var(--cl-hit-min);
  margin-block-start: var(--cl-space-3);
  font-size: var(--cl-fs-subhead);
}
.availability small {
  margin-block-start: var(--cl-space-1);
}
.availability input {
  --track-width: var(--cl-space-9);
  --thumb-size: var(--cl-space-6);
  --track-height: calc(var(--thumb-size) + var(--cl-space-1));
  appearance: none;
  position: relative;
  flex: none;
  width: var(--track-width);
  height: var(--cl-hit-min);
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.availability input::before,
.availability input::after {
  content: '';
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  border-radius: var(--cl-radius-pill);
}
.availability input::before {
  inset-inline: 0;
  height: var(--track-height);
  background-color: var(--cl-line-strong);
  transition: background-color var(--cl-dur-state) var(--cl-ease-standard);
}
.availability input::after {
  left: calc((var(--track-height) - var(--thumb-size)) / 2);
  width: var(--thumb-size);
  height: var(--thumb-size);
  background: white;
  box-shadow: var(--cl-shadow-1);
  transition: transform var(--cl-dur-state) var(--cl-ease-standard);
}
.availability input:checked::before {
  background-color: var(--cl-accent-fill);
}
.availability input:checked::after {
  transform: translate(calc(var(--track-width) - var(--track-height)), -50%);
}
.legacy-icon {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.section-heading {
  margin-block: var(--cl-space-5) var(--cl-space-4);
  padding-block-start: var(--cl-space-5);
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}
.section-heading h3 {
  flex: none;
  font-size: var(--cl-fs-headline);
}
.section-heading span {
  color: var(--cl-accent);
}
.confirm {
  flex-wrap: wrap;
  gap: var(--cl-space-1);
  font-size: var(--cl-fs-footnote);
}
.confirm button {
  padding-inline: var(--cl-space-1);
  min-width: var(--cl-hit-min);
}
.save-actions {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--cl-space-3);
}
.save-error,
.abandon {
  color: var(--cl-danger);
}
</style>
