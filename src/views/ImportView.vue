<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ledgerRepository } from '../repositories/ledger'
import { parseCsvDocument, type CsvDocument } from '../domain/csv'
import {
  CSV_FIELD_LABELS, CSV_IMPORT_FIELDS, buildCsvImportPreview, detectFieldMapping,
  categorySourcesFor, suggestCategoryMapping, suggestProjectMapping,
  validateFieldMapping, type CsvFieldMapping, type CsvImportField,
  type CsvImportPreview,
} from '../domain/csv-import'
import { commitCsvImport } from '../services/csv-import'
import { formatFen } from '../domain/money'
import { useHeaderMonth } from '../composables/useHeaderMonth'
import type { Category, Transaction, TransactionType } from '../domain/types'

type Stage = 'map' | 'review' | 'done'

const router = useRouter()
const headerMonth = useHeaderMonth()
const fileInput = ref<HTMLInputElement | null>(null)
const fileName = ref('')
const document = ref<CsvDocument | null>(null)
const mapping = ref<CsvFieldMapping>({ datetime: null, date: null, time: null, amount: null, type: null, category: null, project: null, note: null })
const defaultType = ref<TransactionType>('expense')
const categoryMapping = ref<Record<string, string>>({})
const projectMapping = ref<Record<string, string>>({})
const existingTransactions = ref<Transaction[]>([])
const categories = ref<Category[]>([])
const overrideRows = ref<number[]>([])
const stage = ref<Stage>('map')
const fileError = ref('')
const importError = ref('')
const busy = ref(false)
const report = ref<CsvImportPreview | null>(null)
const reading = ref(false)

const fieldOptions = CSV_IMPORT_FIELDS.map(field => ({ field, label: CSV_FIELD_LABELS[field] }))
const categorySources = computed(() => document.value ? categorySourcesFor(document.value, mapping.value, defaultType.value) : [])
const activeCategories = computed(() => categories.value.filter(category => category.isActive))
const projectGroups = computed(() => {
  if (!document.value || mapping.value.project === null) return []
  const index = mapping.value.project
  const groups = new Map<string, string>()
  for (const row of document.value.rows) {
    const value = (row[index] ?? '').trim()
    if (!value) continue
    const key = value.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase()
    if (!groups.has(key)) groups.set(key, value)
  }
  return [...groups].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
})
const projectTargets = computed(() => {
  const values = new Set<string>()
  for (const tx of existingTransactions.value) if (tx.project?.trim()) values.add(tx.project.trim())
  for (const value of Object.values(projectMapping.value)) if (value.trim()) values.add(value.trim())
  return [...values].sort((a, b) => a.localeCompare(b, 'zh-CN'))
})

const previewResult = computed<{ plan: CsvImportPreview | null; error: string }>(() => {
  if (!document.value) return { plan: null, error: '' }
  try {
    const plan = buildCsvImportPreview({
      document: document.value, mapping: mapping.value, defaultType: defaultType.value,
      categoryMapping: categoryMapping.value, projectMapping: projectMapping.value,
      existingTransactions: existingTransactions.value, categories: categories.value,
      duplicateOverrides: overrideRows.value,
    })
    return { plan, error: '' }
  } catch (error) {
    return { plan: null, error: error instanceof Error ? error.message : '无法生成预览' }
  }
})
const preview = computed(() => previewResult.value.plan)
const previewError = computed(() => previewResult.value.error)
const fieldErrors = computed(() => document.value ? validateFieldMapping(mapping.value, document.value.headers) : [])
const importable = computed(() => Boolean(preview.value && preview.value.errorCount === 0 && preview.value.importCount > 0))
const duplicateRows = computed(() => preview.value?.rows.filter(row => row.valid && row.duplicate) ?? [])
const errorRows = computed(() => preview.value?.rows.filter(row => row.errors.length > 0) ?? [])

async function loadFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  reading.value = true
  fileError.value = ''
  importError.value = ''
  report.value = null
  try {
    const text = await file.text()
    const parsed = parseCsvDocument(text)
    if (!parsed.rows.length) throw new Error('CSV 只有表头，没有可预览的数据行')
    const [existing, categoryRows] = await Promise.all([ledgerRepository.list(), ledgerRepository.categories()])
    document.value = parsed
    existingTransactions.value = existing
    categories.value = categoryRows
    fileName.value = file.name
    mapping.value = detectFieldMapping(parsed.headers)
    defaultType.value = 'expense'
    categoryMapping.value = suggestCategoryMapping(parsed, mapping.value, categoryRows, 'expense')
    projectMapping.value = suggestProjectMapping(parsed, mapping.value, existing)
    overrideRows.value = []
    stage.value = 'map'
  } catch (error) {
    document.value = null
    fileName.value = ''
    fileError.value = error instanceof Error ? error.message : '读取 CSV 文件失败'
  } finally {
    reading.value = false
  }
}

function refreshSuggestions() {
  if (!document.value) return
  categoryMapping.value = suggestCategoryMapping(document.value, mapping.value, categories.value, defaultType.value)
  projectMapping.value = suggestProjectMapping(document.value, mapping.value, existingTransactions.value)
  overrideRows.value = []
}

function setMapping(field: CsvImportField, event: Event) {
  const raw = (event.target as HTMLSelectElement).value
  mapping.value = { ...mapping.value, [field]: raw === '' ? null : Number(raw) }
  refreshSuggestions()
}

function setDefaultType(type: TransactionType) {
  if (defaultType.value === type) return
  defaultType.value = type
  refreshSuggestions()
}

function resetFieldDetection() {
  if (!document.value) return
  mapping.value = detectFieldMapping(document.value.headers)
  refreshSuggestions()
}

function toggleOverride(rowIndex: number, event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  if (checked && !overrideRows.value.includes(rowIndex)) overrideRows.value = [...overrideRows.value, rowIndex]
  if (!checked) overrideRows.value = overrideRows.value.filter(index => index !== rowIndex)
}

function goReview() {
  if (!preview.value || previewError.value) return
  stage.value = 'review'
}

function backToMapping() {
  if (busy.value) return
  stage.value = 'map'
}

async function confirmImport() {
  if (busy.value || !importable.value || !document.value) return
  busy.value = true
  importError.value = ''
  try {
    const done = await commitCsvImport({
      document: document.value, mapping: mapping.value, defaultType: defaultType.value,
      categoryMapping: categoryMapping.value, projectMapping: projectMapping.value,
      duplicateOverrides: overrideRows.value,
    })
    report.value = done
    stage.value = 'done'
    const month = done.dateRange?.from.slice(0, 7)
    if (month) headerMonth?.set(month)
    overrideRows.value = []
  } catch (error) {
    importError.value = error instanceof Error ? error.message : '导入失败，账本未改变'
  } finally {
    busy.value = false
  }
}

function goLedger() {
  void router.push('/')
}

function anotherFile() {
  report.value = null
  document.value = null
  fileName.value = ''
  fileError.value = ''
  importError.value = ''
  stage.value = 'map'
  overrideRows.value = []
  void Promise.resolve().then(() => fileInput.value?.focus())
}

function typeLabel(type: TransactionType) { return type === 'income' ? '收入' : '支出' }
function reasonLabel(reason?: 'importKey' | 'signature') { return reason === 'importKey' ? '同源记录已在账本中' : '完整字段与已有记录相同' }
</script>

<template>
  <section class="import-heading">
    <p class="cl-eyebrow">IMPORT CSV</p>
    <h1>导入 CSV</h1>
    <p class="import-lead">先映射、再预览、最后确认。导入只追加新账单，不会删除或覆盖已有交易。</p>
  </section>

  <section v-if="stage !== 'done'" class="panel import-start">
    <label class="import-file-label" for="csv-file-input"><strong>选择 CSV 文件</strong><small>支持 UTF-8 CSV，带表头；可自动识别逗号、分号或制表符。</small></label>
    <input id="csv-file-input" ref="fileInput" class="import-file-input" type="file" accept=".csv,text/csv" data-testid="csv-file" :disabled="reading || busy" @change="loadFile" />
    <p class="import-privacy">文件只在当前页面内存中解析，不上传、不保存原文件；确认导入前不会写入账本。</p>
    <p v-if="fileError" class="notice notice-error" role="alert">{{ fileError }}</p>
    <p v-if="reading" class="import-muted" role="status">正在读取并分析字段…</p>
  </section>

  <template v-if="document && stage !== 'done'">
    <section class="import-meta" aria-label="当前文件">
      <span><strong>{{ fileName }}</strong> · {{ document.rows.length }} 行数据 · {{ document.headers.length }} 列</span>
      <button v-if="!busy" type="button" class="cl-button cl-button--ghost" @click="anotherFile">换一个文件</button>
    </section>

    <section v-if="stage === 'map'" class="panel import-map">
      <div class="import-step-title"><span>1</span><div><h2>字段映射</h2><p>自动识别结果可以修改；同一列只能映射到一个字段。</p></div></div>
      <div class="import-field-grid">
        <label v-for="option in fieldOptions" :key="option.field" class="import-field">
          <span>{{ option.label }}</span>
          <select :value="mapping[option.field] === null ? '' : String(mapping[option.field])" :aria-label="`${option.label}列`" @change="setMapping(option.field, $event)">
            <option value="">不导入</option>
            <option v-for="(header, index) in document.headers" :key="index" :value="String(index)">{{ index + 1 }}. {{ header || '（空表头）' }}</option>
          </select>
        </label>
      </div>
      <div class="import-default-type">
        <span>文件没有收支类型列或该列为空时：</span>
        <button type="button" :aria-pressed="defaultType === 'expense'" @click="setDefaultType('expense')">全部按支出</button>
        <button type="button" :aria-pressed="defaultType === 'income'" @click="setDefaultType('income')">全部按收入</button>
      </div>
      <p v-if="fieldErrors.length" class="notice notice-error" role="alert">{{ fieldErrors.join('；') }}</p>
      <div class="import-map-actions"><button type="button" class="cl-button cl-button--ghost" @click="resetFieldDetection">按表头重新识别</button></div>

      <div v-if="categorySources.length" class="import-map-group">
        <h3>分类映射</h3>
        <p class="import-muted">按收支类型分别匹配，优先使用同名分类。请确认或修改预填项。</p>
        <div class="import-map-list">
          <label v-for="source in categorySources" :key="source.key" class="import-map-row">
            <code>{{ typeLabel(source.type) }} · {{ source.name }}</code><span aria-hidden="true">→</span>
            <select v-model="categoryMapping[source.key]" :aria-label="`${typeLabel(source.type)} · ${source.name} 对应分类`">
              <option value="">未映射</option>
              <option v-for="category in activeCategories.filter(item => item.type === source.type)" :key="category.id" :value="category.id">{{ typeLabel(category.type) }} · {{ category.name }}</option>
            </select>
          </label>
        </div>
      </div>

      <div v-if="projectGroups.length" class="import-map-group">
        <h3>项目映射</h3>
        <p class="import-muted">项目被改写或归并时，备注会自动追加“原项目：…”，不会覆盖原备注；只有大小写或空白差异时不追加。留空表示不设项目。</p>
        <div class="import-map-list">
          <label v-for="group in projectGroups" :key="group.key" class="import-map-row">
            <code>{{ group.label }}</code><span aria-hidden="true">→</span>
            <input v-model="projectMapping[group.key]" type="text" maxlength="60" list="project-target-options" :aria-label="`${group.label} 对应项目`" placeholder="留空则不设项目" />
          </label>
        </div>
        <datalist id="project-target-options"><option v-for="name in projectTargets" :key="name" :value="name" /></datalist>
      </div>

      <p v-if="previewError" class="notice notice-error" role="alert">{{ previewError }}</p>
      <div class="import-actions">
        <p v-if="preview" class="import-preview-hint">当前预览：{{ preview.validCount }} 条通过校验，{{ preview.errorCount }} 条有错误，{{ preview.duplicateCount }} 条重复。</p>
        <button type="button" class="cl-button cl-button--primary" :disabled="!preview || Boolean(previewError)" @click="goReview">生成导入预览</button>
      </div>
    </section>

    <section v-else-if="stage === 'review'" class="import-review">
      <div class="import-step-title"><span>2</span><div><h2>预览与核对</h2><p>这一步不会写入。核对无误后，点击最下方按钮才会真正追加账单。</p></div></div>
      <template v-if="preview">
        <div class="import-summary-grid">
          <div><span>文件数据行</span><strong>{{ preview.totalRows }}</strong></div>
          <div><span>通过校验</span><strong>{{ preview.validCount }}</strong></div>
          <div><span>新增（默认）</span><strong>{{ preview.newCount }}</strong></div>
          <div><span>重复（默认跳过）</span><strong>{{ preview.duplicateCount }}</strong></div>
          <div><span>校验错误</span><strong>{{ preview.errorCount }}</strong></div>
          <div><span>本次将导入</span><strong>{{ preview.importCount }}</strong></div>
        </div>
        <div class="import-amount-check">
          <div><span>文件有效金额</span><strong class="cl-money">¥{{ formatFen(preview.validAmountFen) }}</strong></div>
          <div><span>本次将写入金额</span><strong class="cl-money">¥{{ formatFen(preview.importAmountFen) }}</strong></div>
          <div v-if="preview.dateRange"><span>日期范围</span><strong>{{ preview.dateRange.from }} 至 {{ preview.dateRange.to }}</strong></div>
        </div>
        <p v-if="preview.warnings.length" class="notice notice-warning" role="status"><span v-for="warning in preview.warnings" :key="warning">{{ warning }}<br /></span></p>
        <p v-if="preview.noteAppendedCount" class="import-muted">其中 {{ preview.noteAppendedCount }} 条项目被改写，备注已追加“原项目：…”。</p>

        <section v-if="errorRows.length" class="import-error-block" aria-label="校验错误">
          <h3>有 {{ errorRows.length }} 行需要修正</h3>
          <p class="import-muted">存在错误的行不会写入；请返回修改字段或分类/项目映射。</p>
          <ul>
            <li v-for="row in errorRows" :key="row.rowIndex"><strong>第 {{ row.line }} 行</strong>：{{ row.errors.join('；') }}</li>
          </ul>
        </section>

        <section v-if="duplicateRows.length" class="import-duplicate-block" aria-label="重复账单">
          <h3>{{ duplicateRows.length }} 条重复账单（默认跳过）</h3>
          <p class="import-muted">不会覆盖已有交易。只有你逐条勾选“仍要导入”的重复行才会追加。</p>
          <div v-for="row in duplicateRows" :key="row.rowIndex" class="import-duplicate-row">
            <span class="import-duplicate-copy">
              <strong>{{ row.transaction?.date }} {{ row.transaction?.time ?? '' }} · {{ row.transaction?.project ?? '未设项目' }} · ¥{{ formatFen(row.transaction?.amount ?? 0) }}</strong>
              <small>{{ reasonLabel(row.duplicateReason) }} · {{ row.transaction?.note || '无备注' }}</small>
            </span>
            <label class="import-override"><input type="checkbox" :checked="overrideRows.includes(row.rowIndex)" :disabled="busy" @change="toggleOverride(row.rowIndex, $event)" /> 仍要导入</label>
          </div>
        </section>

        <section class="import-report-block">
          <h3>分类汇总（全部有效行）</h3>
          <div class="import-report-table">
            <div v-for="item in preview.categorySummary" :key="item.id" class="import-report-row"><span>{{ typeLabel(item.type) }} · {{ item.name }}</span><small>{{ item.count }} 笔</small><strong class="cl-money">¥{{ formatFen(item.amountFen) }}</strong></div>
          </div>
        </section>
        <section class="import-report-block">
          <h3>项目汇总（全部有效行）</h3>
          <div class="import-report-table import-report-table--scroll">
            <div v-for="item in preview.projectSummary" :key="item.project" class="import-report-row"><span>{{ item.project }}</span><small>{{ item.count }} 笔</small><strong class="cl-money">¥{{ formatFen(item.amountFen) }}</strong></div>
            <p v-if="!preview.projectSummary.length" class="import-muted">没有带项目的账单</p>
          </div>
          <p v-if="preview.withoutProjectCount" class="import-muted">另有 {{ preview.withoutProjectCount }} 条有效账单未设项目。</p>
        </section>

        <details class="import-rows">
          <summary>逐行明细（{{ preview.rows.length }} 行）</summary>
          <div class="import-row-list" role="list">
            <div v-for="row in preview.rows" :key="row.rowIndex" class="import-preview-row" role="listitem">
              <span class="import-row-line">{{ row.line }}</span>
              <span class="import-row-main">
                <strong>{{ row.transaction ? `${row.transaction.date} ${row.transaction.time ?? ''} · ${row.transaction.project ?? '未设项目'}` : '无法导入' }}</strong>
                <small v-if="row.transaction">{{ row.transaction.type === 'expense' ? '支出' : '收入' }} · {{ categories.find(c => c.id === row.transaction?.categoryId)?.name }} · {{ row.transaction.note || '无备注' }}</small>
                <small v-else class="import-row-error">{{ row.errors.join('；') }}</small>
              </span>
              <span v-if="row.transaction" class="import-row-side"><strong class="cl-money">¥{{ formatFen(row.transaction.amount) }}</strong><small>{{ row.duplicate ? (overrideRows.includes(row.rowIndex) ? '重复 · 仍导入' : '重复 · 跳过') : '新增' }}</small></span>
            </div>
          </div>
        </details>

        <p v-if="importError" class="notice notice-error" role="alert">{{ importError }}</p>
        <div class="import-confirm-bar">
          <button type="button" class="cl-button cl-button--ghost" :disabled="busy" @click="backToMapping">返回修改映射</button>
          <button v-if="preview.errorCount > 0" type="button" class="cl-button cl-button--ghost" @click="backToMapping">先修正 {{ preview.errorCount }} 行错误</button>
          <button v-else-if="preview.importCount === 0" type="button" class="cl-button" disabled>没有需要追加的账单</button>
          <button v-else type="button" class="cl-button cl-button--primary" :disabled="busy || !importable" @click="confirmImport">{{ busy ? '正在写入…' : `确认追加 ${preview.importCount} 笔账单` }}</button>
        </div>
        <p class="import-privacy">确认后会用一个数据库事务追加这些新账单。任何一行写入失败都会整批回滚，已有账单不会被修改或删除。</p>
      </template>
    </section>
  </template>

  <section v-if="stage === 'done' && report" class="import-done panel">
    <p class="cl-eyebrow">IMPORT COMPLETE</p>
    <h2>导入完成</h2>
    <p class="import-done-lead">已向账本追加 <strong>{{ report.importCount }}</strong> 笔账单{{ report.duplicateCount ? `，跳过 ${report.duplicateCount} 条重复` : '' }}{{ report.errorCount ? `，${report.errorCount} 条错误未写入` : '' }}。</p>
    <div class="import-summary-grid">
      <div><span>本次导入</span><strong>{{ report.importCount }} 笔</strong></div>
      <div><span>导入金额</span><strong class="cl-money">¥{{ formatFen(report.importAmountFen) }}</strong></div>
      <div v-if="report.dateRange"><span>日期范围</span><strong>{{ report.dateRange.from }} 至 {{ report.dateRange.to }}</strong></div>
    </div>
    <div class="import-actions">
      <button type="button" class="cl-button cl-button--primary" @click="goLedger">查看账本</button>
      <button type="button" class="cl-button cl-button--ghost" @click="anotherFile">继续导入另一个文件</button>
    </div>
    <p class="import-privacy">建议再导入同一个文件一次：重复账单应全部被跳过；也可以到设置里导出 JSON 备份留底。</p>
  </section>

  <p class="import-back"><RouterLink to="/settings">← 返回设置</RouterLink></p>
</template>

<style scoped>
.import-heading { display: grid; gap: var(--cl-space-2); }
.import-heading h1 { margin: 0; }
.import-lead { margin: 0; color: var(--cl-text-2); font-size: var(--cl-fs-subhead); line-height: var(--cl-lh-subhead); }
.import-start { display: grid; gap: var(--cl-space-3); margin-top: var(--cl-space-5); }
.import-file-label { display: grid; gap: var(--cl-space-1); }
.import-file-label small { color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.import-file-input { inline-size: 100%; box-sizing: border-box; min-height: var(--cl-hit-min); padding: var(--cl-space-2); border: var(--cl-hairline) solid var(--cl-line-strong); border-radius: var(--cl-radius-md); background: var(--cl-surface); color: var(--cl-text-1); }
.import-privacy { margin: 0; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.import-muted { margin: 0; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.import-meta { display: flex; align-items: center; justify-content: space-between; gap: var(--cl-space-3); margin-top: var(--cl-space-4); padding: var(--cl-space-2) var(--cl-space-3); border-radius: var(--cl-radius-md); background: var(--cl-fill-1); font-size: var(--cl-fs-footnote); }
.import-map { display: grid; gap: var(--cl-space-4); margin-top: var(--cl-space-4); }
.import-step-title { display: flex; align-items: flex-start; gap: var(--cl-space-3); }
.import-step-title > span { display: grid; place-items: center; flex: none; inline-size: 28px; block-size: 28px; border-radius: var(--cl-radius-pill); background: var(--cl-accent-fill); color: var(--cl-on-accent); font-weight: var(--cl-weight-semibold); }
.import-step-title h2 { margin: 0; }
.import-step-title p { margin: var(--cl-space-1) 0 0; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.import-field-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--cl-space-3); }
.import-field { display: grid; gap: var(--cl-space-1); font-size: var(--cl-fs-footnote); color: var(--cl-text-2); }
.import-field select, .import-map-row select, .import-map-row input { box-sizing: border-box; inline-size: 100%; min-height: var(--cl-hit-min); padding: 0 var(--cl-space-2); border: var(--cl-hairline) solid var(--cl-line-strong); border-radius: var(--cl-radius-sm); background: var(--cl-surface); color: var(--cl-text-1); font-size: var(--cl-fs-footnote); }
.import-default-type { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cl-space-2); color: var(--cl-text-2); font-size: var(--cl-fs-footnote); }
.import-default-type button { min-height: var(--cl-hit-min); padding: 0 var(--cl-space-3); border: var(--cl-hairline) solid var(--cl-line-strong); border-radius: var(--cl-radius-pill); color: var(--cl-text-2); }
.import-default-type button[aria-pressed='true'] { background: var(--cl-accent-fill); color: var(--cl-on-accent); border-color: transparent; }
.import-map-group { display: grid; gap: var(--cl-space-2); }
.import-map-group h3, .import-report-block h3, .import-duplicate-block h3, .import-error-block h3 { margin: 0; }
.import-map-list { display: grid; gap: var(--cl-space-2); }
.import-map-row { display: grid; grid-template-columns: minmax(90px, 1fr) auto minmax(130px, 1.2fr); align-items: center; gap: var(--cl-space-2); }
.import-map-row code { overflow-wrap: anywhere; color: var(--cl-text-1); font-size: var(--cl-fs-footnote); }
.import-map-actions { display: flex; justify-content: flex-start; }
.import-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--cl-space-3); margin-top: var(--cl-space-3); }
.import-preview-hint { margin: 0; color: var(--cl-text-2); font-size: var(--cl-fs-footnote); }
.import-review { display: grid; gap: var(--cl-space-4); margin-top: var(--cl-space-4); }
.import-summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: var(--cl-space-2); }
.import-summary-grid > div, .import-amount-check > div { display: grid; gap: var(--cl-space-1); padding: var(--cl-space-3); border-radius: var(--cl-radius-md); background: var(--cl-fill-1); }
.import-summary-grid span, .import-amount-check span { color: var(--cl-text-3); font-size: var(--cl-fs-caption); }
.import-summary-grid strong { font-size: var(--cl-fs-title-2); }
.import-amount-check { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--cl-space-2); }
.import-amount-check strong { font-size: var(--cl-fs-subhead); }
.import-error-block, .import-duplicate-block, .import-report-block { display: grid; gap: var(--cl-space-2); padding: var(--cl-space-3); border-radius: var(--cl-radius-md); background: var(--cl-fill-1); }
.import-error-block { border: var(--cl-hairline) solid var(--cl-danger); }
.import-error-block ul { margin: 0; padding-inline-start: var(--cl-space-5); color: var(--cl-danger); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.import-duplicate-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--cl-space-2); padding: var(--cl-space-2) 0; border-block-start: var(--cl-hairline) solid var(--cl-line); }
.import-duplicate-copy { display: grid; gap: var(--cl-space-1); min-inline-size: 0; font-size: var(--cl-fs-footnote); }
.import-duplicate-copy small { color: var(--cl-text-3); overflow-wrap: anywhere; }
.import-override { display: inline-flex; align-items: center; gap: var(--cl-space-2); min-height: var(--cl-hit-min); font-size: var(--cl-fs-footnote); white-space: nowrap; }
.import-override input { inline-size: 18px; block-size: 18px; accent-color: var(--cl-accent); }
.import-report-table { display: grid; gap: var(--cl-space-1); }
.import-report-table--scroll { max-block-size: 320px; overflow-y: auto; }
.import-report-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: var(--cl-space-3); align-items: baseline; padding: var(--cl-space-1) 0; border-block-start: var(--cl-hairline) solid var(--cl-line); font-size: var(--cl-fs-footnote); }
.import-report-row span { overflow-wrap: anywhere; }
.import-report-row small { color: var(--cl-text-3); white-space: nowrap; }
.import-rows { border-radius: var(--cl-radius-md); background: var(--cl-fill-1); padding: var(--cl-space-3); }
.import-rows summary { cursor: pointer; min-height: var(--cl-hit-min); display: flex; align-items: center; font-weight: var(--cl-weight-semibold); }
.import-row-list { max-block-size: 420px; overflow-y: auto; margin-top: var(--cl-space-2); }
.import-preview-row { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: var(--cl-space-2); align-items: start; padding: var(--cl-space-2) 0; border-block-start: var(--cl-hairline) solid var(--cl-line); font-size: var(--cl-fs-footnote); }
.import-row-line { color: var(--cl-text-4); font-variant-numeric: var(--cl-num-variant); }
.import-row-main { display: grid; gap: var(--cl-space-1); min-inline-size: 0; }
.import-row-main small { color: var(--cl-text-3); overflow-wrap: anywhere; }
.import-row-error { color: var(--cl-danger) !important; }
.import-row-side { display: grid; justify-items: end; gap: var(--cl-space-1); font-size: var(--cl-fs-footnote); text-align: end; }
.import-row-side small { color: var(--cl-text-3); font-size: var(--cl-fs-caption-2); white-space: nowrap; }
.import-confirm-bar { display: flex; flex-wrap: wrap; gap: var(--cl-space-2); justify-content: flex-end; margin-top: var(--cl-space-4); }
.import-done { display: grid; gap: var(--cl-space-3); margin-top: var(--cl-space-4); }
.import-done h2 { margin: 0; }
.import-done-lead { margin: 0; color: var(--cl-text-2); }
.import-back { margin-top: var(--cl-space-5); font-size: var(--cl-fs-footnote); }
.notice-error { color: #9a4f43; background: #f6e9e5; }
.notice-warning { color: #7c5a16; background: #f8efd9; }
@media (max-width: 480px) {
  .import-map-row { grid-template-columns: minmax(70px, 1fr) auto minmax(110px, 1.2fr); }
  .import-meta { align-items: flex-start; flex-direction: column; }
  .import-confirm-bar { justify-content: stretch; }
  .import-confirm-bar .cl-button { flex: 1 1 auto; }
}
</style>
