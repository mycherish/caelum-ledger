<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { localDate } from '../domain/date'
import { normalizeAmountInput } from '../domain/money'
import { BriefcaseBusiness, PencilLine } from '@lucide/vue'
import CategoryIcon from './CategoryIcon.vue'
import type { ProjectSuggestion, ProjectSuggestionGroups } from '../domain/project-suggestions'
import { projectMatchKey } from '../domain/project'
import type { Category, TransactionType } from '../domain/types'

/**
 * 记账表单展示层：收支分段 / 原生金额输入 / 分类网格 / 日期、时间、项目与备注。
 * 只负责展示与抛事件，不碰仓储、路由与金额计算；金额字符串由 RecordSheet 维护。
 */
const props = defineProps<{
  type: TransactionType
  refundMinDate?: string
  /** 金额输入串（元），由原生 inputmode=decimal 输入经 normalizeAmountInput 归一化后回传 */
  amount: string
  amountError: string
  /** 当前收支类型下可用的分类（已过滤 isActive） */
  categories: Category[]
  categoryId: string
  /** 编辑回填时原分类已停用：额外渲染一个禁用态占位 */
  missingCategory?: Category | null
  date: string
  dateError: string
  time: string
  timeError: string
  project: string
  projectError: string
  /** 由 transactions.project 实时聚合的推荐；不传时不渲染推荐标签 */
  projectSuggestions?: ProjectSuggestionGroups
  note: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:amount': [amount: string]
  'update:categoryId': [id: string]
  'update:date': [date: string]
  'update:time': [time: string]
  'update:project': [project: string]
  'update:note': [note: string]
}>()

/* 常驻手势板可能跨午夜继续存在，日期上限必须能在每次打开或点选日期前刷新。 */
const maxDate = ref(localDate())
const narrow = window.matchMedia?.('(max-width: 359px)')
const previewCount = ref(narrow?.matches ? 4 : 5)
function resizeCategories(event: MediaQueryListEvent) {
  previewCount.value = event.matches ? 4 : 5
}
narrow?.addEventListener?.('change', resizeCategories)
onBeforeUnmount(() => narrow?.removeEventListener?.('change', resizeCategories))
const categoriesExpanded = ref(false)
const categoryToggle = ref<HTMLButtonElement | null>(null)
const amountInput = ref<HTMLInputElement | null>(null)
const categoryPreviewLimit = computed(() => previewCount.value - (props.missingCategory ? 1 : 0))
const canExpandCategories = computed(() => props.categories.length > categoryPreviewLimit.value)
const visibleCategories = computed(() => {
  if (categoriesExpanded.value) return props.categories
  const preview = props.categories.slice(0, categoryPreviewLimit.value)
  const selected = props.categories.find(item => item.id === props.categoryId)
  if (selected && !preview.includes(selected)) preview[preview.length - 1] = selected
  return preview
})
const hiddenCategoryCount = computed(() => Math.max(0, props.categories.length - visibleCategories.value.length))
/* 编辑旧账单的已停用占位也真实渲染在网格里，展开后的「全部 N 个」要把它算进去。 */
const displayedCategoryCount = computed(() => props.categories.length + (props.missingCategory ? 1 : 0))
const notePlaceholder = '添加备注'
const projectFocused = ref(false)
const holdingLayout = ref(false)
let releaseTimer: number | undefined

// 项目失焦会挪动后续控件。等本次指针释放及 click 投递后再允许收起。
function holdProjectLayout(event: PointerEvent) {
  if (!showProjectSuggestions.value || !event.isPrimary) return
  window.clearTimeout(releaseTimer)
  holdingLayout.value = true
  window.addEventListener('pointerup', releaseLayout, true)
  window.addEventListener('pointercancel', releaseLayout, true)
  window.addEventListener('blur', releaseLayout)
}

function stopHolding() {
  window.removeEventListener('pointerup', releaseLayout, true)
  window.removeEventListener('pointercancel', releaseLayout, true)
  window.removeEventListener('blur', releaseLayout)
  window.clearTimeout(releaseTimer)
}

function releaseLayout(event: Event) {
  if ('isPrimary' in event && !event.isPrimary) return
  stopHolding()
  releaseTimer = window.setTimeout(() => {
    holdingLayout.value = false
  }, 0)
}

/* 推荐区只占一行：空输入优先常用、不足 3 个用最近补齐；搜索沿用领域层匹配顺序。 */
const PROJECT_SUGGESTION_LIMIT = 3
const visibleProjectSuggestions = computed<ProjectSuggestion[]>(() => {
  const suggestions = props.projectSuggestions
  if (!suggestions) return []
  if (suggestions.query) return suggestions.matches.slice(0, PROJECT_SUGGESTION_LIMIT)
  const seen = new Set<string>()
  const visible: ProjectSuggestion[] = []
  for (const item of [...suggestions.frequent, ...suggestions.recent]) {
    if (visible.length >= PROJECT_SUGGESTION_LIMIT) break
    const key = projectMatchKey(item.name)
    if (seen.has(key)) continue
    seen.add(key)
    visible.push(item)
  }
  return visible
})
const hasProjectSuggestions = computed(() => visibleProjectSuggestions.value.length > 0)
const showProjectSuggestions = computed(
  () => (projectFocused.value || holdingLayout.value) && hasProjectSuggestions.value,
)
/** iOS 原生 date 控件会把值绘制在控件顶部且水平居中；这里只做「显示文本」，真正的原生 input 透明叠在值区域上负责唤起 picker。 */
const dateLabel = computed(() => {
  const [year, month, day] = props.date.split('-')
  if (!year || !month || !day) return ''
  return `${year}年${Number(month)}月${Number(day)}日`
})

function selectCategory(id: string) {
  if (props.disabled) return
  emit('update:categoryId', id)
  categoriesExpanded.value = false
}

async function toggleCategoryGrid() {
  if (props.disabled) return
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
  categoriesExpanded.value = !categoriesExpanded.value
  /* 键盘收起后保留分类标题的位置。 */
  await nextTick()
  categoryToggle.value?.scrollIntoView?.({ block: 'nearest' })
}

/* 外部切换收支类型时也回到一行常用分类，避免展开态串到另一种类型。 */
watch(() => props.type, () => { categoriesExpanded.value = false })

function onDateInput(event: Event) {
  emit('update:date', (event.target as HTMLInputElement).value)
}

function refreshDateBounds() {
  maxDate.value = localDate()
}

function onTimeInput(event: Event) {
  emit('update:time', (event.target as HTMLInputElement).value)
}

/* 原生金额输入：只做文本归一化并回传，金额转整数分与校验仍由 RecordSheet/domain 负责。 */
function onAmountInput(event: Event) {
  const input = event.target as HTMLInputElement
  const normalized = normalizeAmountInput(input.value)
  if (input.value !== normalized) {
    const caret = input.selectionStart ?? input.value.length
    const shift = normalized.length - input.value.length
    input.value = normalized
    const nextCaret = Math.max(0, Math.min(normalized.length, caret + shift))
    input.setSelectionRange?.(nextCaret, nextCaret)
  }
  emit('update:amount', normalized)
}

/** 供 RecordSheet 在首次数据加载、真实金额输入挂载后单次调用；返回是否已成为活动输入。 */
function focusAmount(options?: FocusOptions): boolean {
  const input = amountInput.value
  if (!input || input.disabled) return false
  if (document.activeElement !== input) input.focus(options)
  return document.activeElement === input
}

function resetForOpen() {
  categoriesExpanded.value = false
  refreshDateBounds()
}

defineExpose({ focusAmount, resetForOpen })

/* 用户手势兜底：点 ¥、数字周围空白也直接聚焦金额。iOS 若不允许异步 focus 自动弹键盘，这次点击本身就是系统允许的用户手势。 */
function onAmountSurfacePointerDown(event: PointerEvent) {
  if (!event.isPrimary || props.disabled) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('input, textarea, select, button, a, label, [contenteditable="true"]')) return
  event.preventDefault()
  event.stopPropagation()
  focusAmount({ preventScroll: true })
}

/* 键盘已经打开时切换输入框，新的活动输入立即滚入可视区；第一次打开由 RecordSheet 的 inset watcher 负责。 */
function onFormFocusIn(event: FocusEvent) {
  const target = event.target
  if (!(target instanceof HTMLElement) || !target.matches('input, textarea, select, [contenteditable="true"]')) return
  void nextTick(() => {
    if (document.activeElement !== target) return
    if (!target.closest('.cl-sheet--keyboard') || !target.closest('.cl-sheet-body')) return
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' })
  })
}

/* 选常用分类保留金额键盘，展开全部或点空白时收起。 */
function onFormPointerDown(event: PointerEvent) {
  if (!event.isPrimary) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('input, textarea, select, label, [contenteditable="true"], .cl-project-suggestions')) return
  const active = document.activeElement
  if (active === amountInput.value && target.closest('.cl-cat-tile, .cl-cat-toggle')) {
    // WebKit 触摸时阻止 pointerdown 可能丢失后续 click，仅在 mousedown 阻止焦点转移。
    return
  }
  if (active instanceof HTMLElement && active.matches('input, textarea, select, [contenteditable="true"]') && active.closest('.cl-record-form')) {
    active.blur()
  }
}

function onProjectInput(event: Event) {
  emit('update:project', (event.target as HTMLInputElement).value)
  projectFocused.value = true
}

function onProjectFocus() {
  projectFocused.value = true
}

function onProjectFocusOut(event: FocusEvent) {
  const region = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && region.contains(event.relatedTarget)) return
  projectFocused.value = false
}

function selectProjectSuggestion(name: string) {
  if (props.disabled) return
  emit('update:project', name)
  projectFocused.value = false
}

function clearTime() {
  if (props.disabled) return
  emit('update:time', '')
}

function onNoteInput(event: Event) {
  emit('update:note', (event.target as HTMLInputElement).value)
}

onBeforeUnmount(stopHolding)
</script>

<template>
  <div class="cl-record-form" @focusin="onFormFocusIn" @pointerdown="onFormPointerDown">
    <div class="cl-amount-hero">
      <div class="cl-amount-block" @pointerdown="onAmountSurfacePointerDown">
        <label for="cl-amount-input" id="cl-amount-label" class="cl-amount-label" :class="{ 'cl-visually-hidden': !refundMinDate }">{{ refundMinDate ? '退款金额' : '金额' }}</label>
        <div
          class="cl-amount-value cl-money"
          :class="{ 'cl-amount-value--empty': !amount, 'cl-amount-value--compact': amount.length >= 10 }"
        >
          <small aria-hidden="true">¥</small>
          <span class="cl-amount-input-wrap">
            <span class="cl-amount-sizer" aria-hidden="true">{{ amount || '0' }}</span>
            <input
              ref="amountInput"
              id="cl-amount-input"
              class="cl-amount-input cl-money"
              type="text"
              inputmode="decimal"
              enterkeyhint="done"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              placeholder="0"
              :value="amount"
              :disabled="disabled"
              :aria-label="refundMinDate ? '退款金额' : '金额'"
              :aria-invalid="amountError ? 'true' : undefined"
              :aria-describedby="amountError ? 'cl-amount-error' : undefined"
              @input="onAmountInput"
            />
          </span>
        </div>
        <p v-if="amountError" id="cl-amount-error" class="cl-form-error" role="alert">{{ amountError }}</p>
      </div>
    </div>

    <slot name="refund" />

    <div v-if="!refundMinDate" class="cl-category-block">
      <span class="cl-field-label" id="cl-category-label">{{ categoriesExpanded ? '全部分类' : '常用分类' }}</span>
      <button
        v-if="canExpandCategories"
        ref="categoryToggle"
        type="button"
        class="cl-cat-toggle"
        :class="{ 'cl-cat-toggle--expanded': categoriesExpanded }"
        aria-controls="cl-cat-options"
        :aria-expanded="categoriesExpanded"
        :disabled="disabled"
        @mousedown.prevent
        @click="toggleCategoryGrid"
      >
        <span class="cl-cat-toggle-label">{{ categoriesExpanded ? '收起分类' : '展开全部' }}</span>
        <span class="cl-cat-toggle-meta cl-visually-hidden">{{ categoriesExpanded ? `已显示全部 ${displayedCategoryCount} 个` : `还有 ${hiddenCategoryCount} 个` }}</span>
        <svg class="cl-cat-toggle-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      <div id="cl-cat-options" class="cl-cat-grid" role="group" aria-labelledby="cl-category-label">
        <button v-if="missingCategory" type="button" class="cl-cat-tile cl-cat-tile--chosen cl-cat-tile--disabled" aria-pressed="true" disabled>
          <CategoryIcon class="cl-cat-icon" :icon="missingCategory.icon" />
          <small>{{ missingCategory.name }}</small>
          <em>已停用</em>
        </button>
        <button
          v-for="category in visibleCategories"
          :key="category.id"
          type="button"
          class="cl-cat-tile"
          :class="{ 'cl-cat-tile--chosen': categoryId === category.id }"
          :aria-pressed="categoryId === category.id"
          :disabled="disabled"
          @mousedown.prevent
          @click="selectCategory(category.id)"
        >
          <CategoryIcon class="cl-cat-icon" :icon="category.icon" />
          <svg v-if="categoryId === category.id" class="cl-cat-check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.2 2.8 2.8 6.2-6.2" /></svg>
          <small>{{ category.name }}</small>
        </button>
      </div>
      <p v-if="!categories.length && !missingCategory" class="cl-form-error" role="alert">没有可用分类</p>
    </div>

    <div class="cl-field-card" :class="{ 'cl-field-compact': !refundMinDate }" @pointerdown.capture="holdProjectLayout">
      <div v-if="!refundMinDate" @focusin="onProjectFocus" @focusout="onProjectFocusOut">
        <label class="cl-field-row">
          <BriefcaseBusiness aria-hidden="true" :size="17" />
          <span class="cl-field-control">
            <input
              class="cl-field-input"
              type="text"
              maxlength="60"
              :value="project"
              placeholder="添加项目"
              :disabled="disabled"
              aria-label="项目"
              autocomplete="off"
              @input="onProjectInput"
              @focus="onProjectFocus"
            />
          </span>
        </label>
        <div
          v-if="showProjectSuggestions"
          class="cl-project-suggestions"
          role="group"
          aria-label="项目推荐"
        >
          <button
            v-for="item in visibleProjectSuggestions"
            :key="'project-' + item.name"
            type="button"
            class="cl-project-tag"
            :disabled="disabled"
            :aria-label="`${item.name}，使用 ${item.count} 次`"
            @pointerdown.prevent
            @mousedown.prevent
            @click="selectProjectSuggestion(item.name)"
          >
            <span>{{ item.name }}</span>
          </button>
        </div>
      </div>
      <div :class="{ 'cl-field-pair': !refundMinDate }">
        <label class="cl-field-row">
          <span class="cl-field-name">日期</span>
          <span class="cl-field-control">
            <span class="cl-field-value" :class="{ 'cl-field-value--empty': !date }" aria-hidden="true">{{
              dateLabel || '选择日期'
            }}</span>
            <input
              class="cl-field-input cl-field-input--date"
              type="date"
              :min="refundMinDate"
              :value="date"
              :max="maxDate"
              :disabled="disabled"
              aria-label="日期"
              @pointerdown="refreshDateBounds"
              @input="onDateInput"
            />
          </span>
        </label>
        <div class="cl-field-row">
          <span class="cl-field-name">时间</span>
          <span class="cl-field-control cl-field-control--time">
            <span class="cl-field-time-value">
              <span class="cl-field-value" :class="{ 'cl-field-value--empty': !time }" aria-hidden="true">{{
                time || '选择时间'
              }}</span>
              <input
                class="cl-field-input cl-field-input--time"
                type="time"
                :value="time"
                :disabled="disabled"
                aria-label="时间"
                @input="onTimeInput"
              />
            </span>
            <button
              v-if="time"
              type="button"
              class="cl-field-clear"
              :disabled="disabled"
              aria-label="清除时间"
              @click="clearTime"
            >
              清除
            </button>
          </span>
        </div>
      </div>
      <label class="cl-field-row">
        <PencilLine aria-hidden="true" :size="17" />
        <span class="cl-field-control">
          <input
            class="cl-field-input"
            type="text"
            aria-label="备注"
            maxlength="100"
            :value="note"
            :placeholder="refundMinDate ? '选填，例如退货、补差价' : notePlaceholder"
            :disabled="disabled"
            @input="onNoteInput"
          />
        </span>
      </label>
    </div>
    <p v-if="dateError" class="cl-form-error" role="alert">{{ dateError }}</p>
    <p v-if="timeError" class="cl-form-error" role="alert">{{ timeError }}</p>
    <p v-if="projectError" class="cl-form-error" role="alert">{{ projectError }}</p>
  </div>
</template>

<style scoped>
.cl-record-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--cl-space-3);
}

.cl-amount-hero {
  display: grid;
  min-width: 0;
  gap: var(--cl-space-2);
}
.cl-amount-block {
  display: grid;
  justify-items: center;
  min-inline-size: 0;
  gap: var(--cl-space-1);
  text-align: center;
}

.cl-amount-label {
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  letter-spacing: 0.08em;
  color: var(--cl-text-3);
  font-weight: var(--cl-weight-medium);
}

.cl-amount-value {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: var(--cl-space-1);
  min-inline-size: 0;
  max-inline-size: 100%;
  color: var(--cl-text-1);
  font-family: var(--cl-font-display);
  font-size: var(--cl-fs-money-hero);
  line-height: var(--cl-lh-money-hero);
  letter-spacing: var(--cl-ls-money-hero);
  font-weight: var(--cl-weight-semibold);
  font-variant-numeric: var(--cl-num-variant);
  font-feature-settings: var(--cl-num-feature);
}

.cl-amount-value small {
  flex: none;
  font-size: var(--cl-fs-title-2);
  line-height: 1;
  font-weight: var(--cl-weight-medium);
  color: var(--cl-text-3);
}

.cl-amount-input-wrap {
  position: relative;
  display: inline-block;
  flex: 0 1 auto;
  min-inline-size: var(--cl-hit-min);
  max-inline-size: 100%;
}

/* 隐藏的等宽文本只负责撑出输入宽度：金额居中，长金额随容器收缩而不是推出 Hero。 */
.cl-amount-sizer {
  display: block;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  visibility: hidden;
}

/* 可见的原生输入透明叠在 sizer 上，继承 Hero 字阶、字距与等宽数字；不再拦截键盘事件。 */
.cl-amount-input {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  outline: none;
  box-shadow: none;
  color: inherit;
  font: inherit;
  line-height: inherit;
  letter-spacing: inherit;
  font-variant-numeric: inherit;
  font-feature-settings: inherit;
  text-align: center;
  caret-color: var(--cl-accent);
  -webkit-appearance: none;
  appearance: none;
  -webkit-tap-highlight-color: transparent;
}

.cl-amount-input::placeholder {
  color: inherit;
  opacity: 1;
}

/* Phase 2.1.3：彻底删除金额光晕/字影装饰副本。真机 iOS 会把透明字芯的阴影绘成围绕 0 的矩形亮斑；
   金额区不再使用任何阴影、描边、底色或裁切装饰，聚焦只切字形颜色并保留原生光标。 */
.cl-amount-value:focus-within {
  color: var(--cl-accent);
}

.cl-amount-value:focus-within small {
  color: inherit;
}

/* 空金额比真实金额退后一层：默认 0 不再像已经输入过 */
.cl-amount-value--empty {
  color: var(--cl-text-3);
  opacity: 0.82;
}

/* 空态被聚焦时只略提亮并保持退后一层，不把 0 变成实输入金额。 */
.cl-amount-value--empty:focus-within {
  color: var(--cl-text-3);
  opacity: 0.82;
}

.cl-amount-value--empty small {
  color: inherit;
}


.cl-amount-hero [role='alert'] {
  color: var(--cl-danger);
}

/* 9 位整数 + 小数的最长金额会超过 Hero 内宽：先降一档字阶，窄屏再随视口收敛，完整显示不截断 */
.cl-amount-value--compact {
  font-size: clamp(30px, 9.7vw, var(--cl-fs-money-hero-compact));
  letter-spacing: var(--cl-ls-money-hero-compact);
}

.cl-amount-value--compact small {
  font-size: var(--cl-fs-body);
}

.cl-category-block {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: var(--cl-space-1);
}
.cl-field-label {
  font-size: var(--cl-fs-subhead);
  font-weight: var(--cl-weight-semibold);
}
.cl-cat-toggle {
  display: flex;
  align-items: center;
  min-height: var(--cl-hit-min);
  color: var(--cl-accent);
  font-size: var(--cl-fs-footnote);
}
.cl-cat-toggle--expanded .cl-cat-toggle-chevron { transform: rotate(180deg); }
.cl-cat-grid {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--cl-space-3) 2px;
  padding-block: var(--cl-space-1);
}
@media (max-width: 359px) {
  .cl-cat-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
.cl-cat-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--cl-text-2);
  touch-action: manipulation;
  transition: transform var(--cl-dur-press) var(--cl-ease-press);
}
.cl-cat-icon {
  inline-size: 42px;
  block-size: 42px;
  border-radius: 15px;
  box-shadow: inset 0 1px 1px var(--cl-surface-highlight), var(--cl-shadow-1);
}
.cl-cat-tile small {
  overflow: hidden;
  max-width: 100%;
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  font-weight: var(--cl-weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cl-cat-tile--chosen { color: var(--cl-accent); }
.cl-cat-tile--chosen .cl-cat-icon {
  outline: 2px solid var(--cl-accent);
  outline-offset: 2px;
  animation: cl-cat-pop 200ms var(--cl-ease-standard);
}
@keyframes cl-cat-pop { from { transform: scale(.9); } 65% { transform: scale(1.05); } }
.cl-cat-tile--chosen small { font-weight: var(--cl-weight-semibold); }
.cl-cat-tile:active:not(:disabled) { transform: scale(.95); }
.cl-cat-tile--disabled {
  opacity: 0.55;
  border-color: var(--cl-line);
  box-shadow: none;
}

.cl-cat-tile--disabled em {
  font-size: var(--cl-fs-caption-2);
  font-style: normal;
  color: var(--cl-danger);
}

/* 选中态不只换色：右上角冰川青小勾给出一眼可辨的状态反馈（读屏由 aria-pressed 表达） */
.cl-cat-check {
  position: absolute;
  top: -4px;
  left: calc(50% + 10px);
  inline-size: 15px;
  block-size: 15px;
  padding: 2px;
  border-radius: var(--cl-radius-pill);
  background: var(--cl-accent-fill);
  color: var(--cl-on-accent);
  box-shadow: var(--cl-shadow-1);
}

/* 项目、日期与时间、备注共用一张瓷白柔拟物表单卡。 */
.cl-field-card {
  overflow: hidden;
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-card);
}

.cl-field-row {
  display: flex;
  align-items: center;
  gap: var(--cl-space-3);
  min-height: 50px;
  padding: 0 var(--cl-space-4);
  transition: background-color var(--cl-dur-press) var(--cl-ease-press), box-shadow var(--cl-dur-press) var(--cl-ease-press);
}

.cl-field-card > * + .cl-field-row,
.cl-field-pair,
.cl-field-row + .cl-field-row {
  border-block-start: var(--cl-hairline) solid var(--cl-line);
}

.cl-field-row:focus-within {
  background: var(--cl-accent-soft);
  box-shadow: inset 3px 0 0 var(--cl-accent);
}

.cl-field-row:focus-within .cl-field-name {
  color: var(--cl-accent);
}

.cl-field-name {
  flex: none;
  min-inline-size: var(--cl-space-7);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-medium);
}

/* 透明原生输入覆盖可见值，保留系统日期和时间选择器。 */
.cl-field-control {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  min-inline-size: 0;
  block-size: 50px;
}

/* 日期的可见文本：普通 DOM 文本，垂直居中完全由 flex 控制（不再受 iOS 原生 date 控件内部绘制影响） */
.cl-field-value {
  inline-size: 100%;
  overflow: hidden;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cl-field-value--empty {
  color: var(--cl-text-4);
}

/* 时间与日期共用同一套可见文本与行内起点；原生控件只作不可见的系统 picker 触发器。 */
.cl-field-control--time { gap: var(--cl-space-2); }
.cl-field-time-value {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  min-inline-size: 0;
  block-size: 100%;
}
.cl-field-time-value .cl-field-value { flex: 1 1 auto; min-inline-size: 0; }
/* 输入本体不再画自己的边框：整行就是热区，输入区 100% 填满右侧 */
.cl-field-input {
  display: block;
  flex: 1 1 auto;
  box-sizing: border-box;
  inline-size: 100%;
  max-inline-size: 100%;
  min-inline-size: 0;
  block-size: 50px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-headline);
  line-height: var(--cl-lh-headline);
}

.cl-field-input::placeholder {
  color: var(--cl-text-4);
}

.cl-field-input:focus-visible {
  outline: 2px solid var(--cl-accent);
  outline-offset: -2px;
  border-radius: var(--cl-radius-xs);
}

.cl-field-input[type='date'], .cl-field-input[type='time'] {
  -webkit-appearance: none;
  appearance: none;
  text-align: start;
}

/* 项目推荐：紧贴输入行的单行横向胶囊，最多 3 个；不用独立背景面板，名称过长时横向滚动。 */
.cl-project-suggestions {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  padding: 0 var(--cl-space-4) var(--cl-space-2);
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-inline: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}

.cl-project-suggestions::-webkit-scrollbar {
  display: none;
}

.cl-project-tag {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  min-height: 36px;
  padding: 0 var(--cl-space-3);
  border: var(--cl-hairline) solid var(--cl-line);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-fill-1);
  box-shadow: var(--cl-shadow-1);
  color: var(--cl-text-2);
  font-size: var(--cl-fs-footnote);
  line-height: 1.1;
  white-space: nowrap;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: background-color var(--cl-dur-press) var(--cl-ease-press), color var(--cl-dur-press) var(--cl-ease-press);
}

.cl-project-tag:active {
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
}

.cl-project-tag:focus-visible {
  outline: 2px solid var(--cl-accent);
  outline-offset: 2px;
}

.cl-project-tag:disabled {
  opacity: 0.5;
}

.cl-field-clear {
  flex: none;
  min-inline-size: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  padding-inline: var(--cl-space-2);
  border-radius: var(--cl-radius-sm);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  white-space: nowrap;
}

.cl-field-clear:disabled {
  opacity: 0.5;
}

/* 记账卡片中并排显示，退款表单沿用原有的两行布局。 */
.cl-field-pair {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
}

.cl-field-pair .cl-field-row {
  position: relative;
  padding-inline: var(--cl-space-4) var(--cl-space-2);
}

.cl-field-pair .cl-field-row + .cl-field-row {
  border-block-start: none;
  border-inline-start: var(--cl-hairline) solid var(--cl-line);
}

.cl-field-pair .cl-field-name {
  position: absolute;
  top: var(--cl-space-2);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
  pointer-events: none;
}

.cl-field-pair .cl-field-control {
  block-size: 58px;
  gap: var(--cl-space-1);
}

.cl-field-pair .cl-field-value {
  padding-block-start: var(--cl-space-4);
  font-variant-numeric: tabular-nums;
}

.cl-field-pair .cl-field-clear {
  padding-inline: 0;
  color: var(--cl-accent);
}

@media (max-width: 374px) {
  .cl-field-pair .cl-field-row {
    padding-inline: var(--cl-space-2) var(--cl-space-1);
  }

  .cl-field-pair .cl-field-value {
    font-size: var(--cl-fs-subhead);
  }

  .cl-cat-tile {
    padding-inline: 2px;
  }
}

/* 原生 date 只负责唤起系统 picker：铺满控件区但透明，值由上面的 .cl-field-value 绘制 */
.cl-field-input--date {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  opacity: 0;
  cursor: pointer;
}
.cl-field-input[type='date']::-webkit-calendar-picker-indicator {
  opacity: 0.35;
}

/* 原生 time 值不参与绘制，避免 iOS Safari 把时间强制居中。 */
.cl-field-input--time {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  opacity: 0;
  cursor: pointer;
}

/* 两行表单，保留原生日期和时间控件。 */
.cl-field-compact {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 136px;
  color: var(--cl-text-3);
}
.cl-field-compact > :first-child { min-width: 0; }
.cl-field-compact > label { grid-area: 2 / 1; }
.cl-field-compact .cl-field-row { padding-inline: 10px; gap: 6px; min-width: 0; }
.cl-field-compact .cl-field-row > svg { flex: none; }
.cl-field-compact .cl-field-pair {
  display: contents;
}
.cl-field-compact .cl-field-pair > label { grid-area: 2 / 2; border-top: 1px solid var(--cl-line); }
.cl-field-compact .cl-field-pair > div { grid-area: 1 / 2; border: 0; }
.cl-field-compact .cl-field-name { display: none; }
.cl-field-compact .cl-field-control { block-size: 50px; }
.cl-field-compact .cl-field-value { padding: 0; color: var(--cl-accent); font-size: 14px; text-align: right; }
.cl-field-compact .cl-field-clear { font-size: 12px; }
.cl-field-compact .cl-field-input { font-size: 16px; }
.cl-field-compact .cl-project-suggestions { max-width: 100%; }
@media (max-width: 359px) {
  .cl-field-compact { grid-template-columns: minmax(0, 1fr) 121px; }
  .cl-field-compact .cl-field-row { padding-inline: 6px; }
  .cl-field-compact .cl-field-value { font-size: 13px; }
}

/* 短屏（如 320×568）：压紧 Hero 的上下留白与段落间距但不缩触控高度，首屏仍读得到分类 */
@media (max-height: 640px) {
  .cl-record-form {
    gap: var(--cl-space-2);
  }

  .cl-amount-hero {
    gap: var(--cl-space-2);
    padding: var(--cl-space-2) var(--cl-space-3);
  }

  .cl-segment {
    gap: 3px;
    padding: 3px;
  }

  .cl-amount-block {
    gap: 0;
  }
}

</style>
