<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { soundEnabled, setSoundEnabled } from '../services/record-sound'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  createBackup,
  createDiagnosticBackup,
  downloadFile,
  exportCsv,
  parseBackupJson,
  restoreBackup,
  RestoreConflictError,
} from '../services/backup'
import { LedgerValueError } from '../services/ledger-value'
import { readLedgerSnapshot } from '../services/ledger-snapshot'
import { subscribeLedgerSync } from '../services/ledger-sync'
import { planV5Categories } from '../domain/category'
import { LOAN_FEATURE_KEY } from '../domain/loan'
import { settingsRepository } from '../repositories/settings'
import type { BackupFile } from '../domain/types'
import BirthdayVideoManager from '../components/birthday/BirthdayVideoManager.vue'
import CategoryManager from '../components/CategoryManager.vue'

const message = ref('')
const errorMessage = ref('')
const preview = shallowRef<{ backup: BackupFile; token: string } | null>(null)
const pendingBackup = computed(() => preview.value?.backup)
const currentTransactionCount = ref(0)
const currentRefundCount = ref(0)
const restoring = ref(false)
const fileBusy = ref(false)
const fileDisabled = computed(() => fileBusy.value || !!preview.value)
const emptyConfirmed = ref(false)
const route = useRoute()
const router = useRouter()
const videoManagerOpen = ref(false)
const categoryManagerOpen = ref(false)
const openBirthdayPreview = inject<(() => void) | null>('openBirthdayPreview', null)
const deferBirthdayAutoShow = inject<(() => void) | null>('deferBirthdayAutoShow', null)
const isDev = import.meta.env.DEV
const diagnosticAvailable = ref(false)
const loanManagementEnabled = ref(false)
const loanSettingBusy = ref(false)

const backupTransactionCount = computed(() => pendingBackup.value?.transactions.length ?? 0)
const backupCategoryCount = computed(() => pendingBackup.value?.categories.length ?? 0)
const backupLoanCount = computed(() => pendingBackup.value?.loans.length ?? 0)
const backupRepaymentCount = computed(() => pendingBackup.value?.loanRepayments.length ?? 0)
const categoryPlan = computed(() => pendingBackup.value && planV5Categories(pendingBackup.value.categories))
const pendingEmpty = computed(() => backupTransactionCount.value === 0)
const canConfirm = computed(
  () => !!pendingBackup.value && !restoring.value && (!pendingEmpty.value || emptyConfirmed.value),
)

function clearFeedback() {
  message.value = ''
  errorMessage.value = ''
}

async function backup(diagnostic = false) {
  if (fileDisabled.value) return
  fileBusy.value = true
  clearFeedback()
  try {
    const data = diagnostic ? await createDiagnosticBackup() : await createBackup()
    const name = diagnostic ? 'caelum-ledger-diagnostic' : 'caelum-ledger'
    const content = diagnostic ? JSON.stringify(data) : JSON.stringify(data, null, 2)
    downloadFile(`${name}-${new Date().toISOString().slice(0, 10)}.json`, content, 'application/json')
    diagnosticAvailable.value = diagnostic
    message.value = diagnostic ? '诊断备份已生成，仅用于保留原始数据，不能直接恢复' : '备份文件已生成'
  } catch (error) {
    diagnosticAvailable.value = true
    const reason = error instanceof Error ? error.message : '未生成文件，请稍后重试'
    errorMessage.value = diagnostic ? `诊断备份失败，${reason}` : reason
  } finally {
    fileBusy.value = false
  }
}

async function restore(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || fileDisabled.value) return
  fileBusy.value = true
  clearFeedback()
  try {
    const backup = parseBackupJson(await file.text())
    const current = await readLedgerSnapshot()
    currentTransactionCount.value = current.snapshot.transactions.length
    currentRefundCount.value = current.snapshot.refunds.length
    preview.value = { backup, token: current.token }
    emptyConfirmed.value = false
  } catch (error) {
    preview.value = null
    if (error instanceof LedgerValueError) diagnosticAvailable.value = true
    errorMessage.value = error instanceof Error ? error.message : '读取备份文件失败，请重试'
  } finally {
    fileBusy.value = false
  }
}

function cancelRestore() {
  if (restoring.value) return
  preview.value = null
  emptyConfirmed.value = false
  errorMessage.value = ''
  message.value = '已取消恢复，账本未改变'
}

async function confirmRestore() {
  if (!canConfirm.value || !preview.value) return
  const { backup, token } = preview.value
  const added = categoryPlan.value?.missing.length ?? 0
  restoring.value = true
  clearFeedback()
  try {
    await restoreBackup(backup, token)
    preview.value = null
    emptyConfirmed.value = false
    diagnosticAvailable.value = false
    message.value = `恢复成功：已导入 ${backup.transactions.length} 笔账单、${backup.refunds.length} 笔退款、${backup.categories.length} 个分类`
    if (added) message.value += `，另补齐 ${added} 个默认分类`
  } catch (error) {
    if (error instanceof RestoreConflictError || error instanceof LedgerValueError) {
      preview.value = null
      emptyConfirmed.value = false
      if (error instanceof LedgerValueError) diagnosticAvailable.value = true
    }
    errorMessage.value = error instanceof Error ? error.message : '恢复失败，请稍后重试'
  } finally {
    restoring.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && pendingBackup.value) cancelRestore()
}

function closeVideoManager() {
  videoManagerOpen.value = false
  if (route.query.birthdayVideo === undefined) return
  const { birthdayVideo: _openedFromBirthday, ...query } = route.query
  void router.replace({ path: route.path, query, hash: route.hash })
}

function openDevBirthdayPreview() {
  if (!isDev || !openBirthdayPreview) return
  videoManagerOpen.value = false
  openBirthdayPreview()
}

function finishBirthdayPreparation() {
  // 先标记「稍后展示」，再由账本首页的路由变化触发重新评估；不写已展示标记。
  deferBirthdayAutoShow?.()
  videoManagerOpen.value = false
  void router.push('/')
}

watch(
  () => route.query.birthdayVideo,
  (value) => { if (value === '1') videoManagerOpen.value = true },
  { immediate: true },
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onMounted(async () => {
  try { loanManagementEnabled.value = await settingsRepository.getLoanManagementEnabled() } catch { loanManagementEnabled.value = false }
})
let stopSync: (() => void) | undefined
onMounted(() => {
  stopSync = subscribeLedgerSync((event) => {
    if (event.kind !== 'restore') return
    preview.value = null
    emptyConfirmed.value = false
    message.value = '其他页面已恢复账本，当前页面已放弃旧的恢复预览'
  })
})

async function toggleLoanManagement(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.checked
  if (loanSettingBusy.value) return
  loanSettingBusy.value = true
  try {
    await settingsRepository.set(LOAN_FEATURE_KEY, next)
    loanManagementEnabled.value = next
  } catch (error) {
    loanManagementEnabled.value = !next
    errorMessage.value = error instanceof Error ? `功能开关保存失败：${error.message}` : '功能开关保存失败，请重试'
  } finally {
    loanSettingBusy.value = false
  }
}
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  stopSync?.()
})
</script>
<template>
  <section class="settings-page">
    <p class="cl-eyebrow">PREFERENCES & DATA</p>
    <h1 class="cl-large-title">设置</h1>
    <div class="settings-group">
      <h2>账本管理</h2>
      <div class="settings-card">
        <button class="setting-row" type="button" aria-haspopup="dialog" @click="categoryManagerOpen = true">
          <span><strong>分类管理</strong><small>添加收支分类，更换图标</small></span><b aria-hidden="true">›</b>
        </button>
      </div>
    </div>
    <div class="settings-group">
      <h2>功能管理</h2>
      <div class="settings-card">
        <label class="setting-row feature-toggle-row">
          <span><strong>记账音效</strong><small>打开记账面板和保存成功时播放提示音</small></span>
          <input class="cl-toggle" type="checkbox" role="switch" :checked="soundEnabled"
            aria-label="记账音效" @change="setSoundEnabled(($event.target as HTMLInputElement).checked)" />
        </label>
        <label class="setting-row feature-toggle-row">
          <span><strong>借贷管理</strong><small>记录借出款、部分归还及待收回金额</small></span>
          <input
            class="cl-toggle"
            type="checkbox"
            role="switch"
            :checked="loanManagementEnabled"
            :disabled="loanSettingBusy"
            aria-label="借贷管理"
            @change="toggleLoanManagement"
          />
        </label>
      </div>
    </div>
    <div class="settings-group">
      <h2>数据管理</h2>
      <div class="settings-card">
        <button class="setting-row" type="button" :disabled="fileDisabled" @click="backup()">
          <span><strong>备份账本</strong><small>导出完整 JSON 数据</small></span><b aria-hidden="true">›</b>
        </button>
        <button v-if="diagnosticAvailable" class="setting-row" type="button" :disabled="fileDisabled" @click="backup(true)">
          <span><strong>导出诊断备份</strong><small>保留原始异常数据，仅供核查，不能直接恢复</small></span><b aria-hidden="true">›</b>
        </button>
        <label class="setting-row file-row">
          <span><strong>恢复账本</strong><small>从 JSON 备份文件恢复</small></span><b aria-hidden="true">›</b>
          <input type="file" accept="application/json,.json" :disabled="fileDisabled" @change="restore" />
        </label>
        <button class="setting-row" @click="exportCsv"><span><strong>导出 CSV</strong><small>用 Excel 或 Numbers 打开</small></span><b>›</b></button>
        <RouterLink class="setting-row" to="/import"><span><strong>导入 CSV</strong><small>先映射、预览核对，再追加到账本</small></span><b>›</b></RouterLink>
      </div>
    </div>
    <div class="settings-group">
      <h2>关于</h2>
      <div class="settings-card">
        <div class="setting-row static"><span><strong>Caelum Ledger</strong><small>云岫账本 · v0.1.0</small></span></div>
        <div class="setting-row static"><span><strong>隐私说明</strong><small>账单只保存在当前设备，不上传服务器</small></span></div>
      </div>
    </div>
    <div class="settings-group">
      <h2>生日彩蛋</h2>
      <div class="settings-card">
        <button class="setting-row" type="button" @click="videoManagerOpen = true"><span><strong>生日彩蛋管理</strong><small>准备视频素材与查看本地存储状态</small></span><b>›</b></button>
      </div>
    </div>
    <div v-if="isDev && openBirthdayPreview" class="settings-group" data-dev-birthday-preview>
      <h2>开发测试</h2>
      <div class="settings-card">
        <button class="setting-row" type="button" @click="openDevBirthdayPreview"><span><strong>生日彩蛋测试</strong><small>仅开发环境 · 重置并直接打开完整流程</small></span><b>›</b></button>
      </div>
    </div>
    <p v-if="message" class="notice" role="status">{{ message }}</p>
    <p v-if="errorMessage && !pendingBackup" class="notice notice-error" role="alert">{{ errorMessage }}</p>
    <p class="settings-footnote">你的数据属于你。建议定期导出备份，避免浏览器数据被清理。</p>
  </section>
  <Teleport to="body">
    <div v-if="pendingBackup" class="restore-backdrop" @click.self="cancelRestore">
      <section class="restore-dialog" role="dialog" aria-modal="true" aria-labelledby="restore-title" @keydown.esc="cancelRestore">
        <p class="restore-eyebrow">RESTORE BACKUP</p>
        <h2 id="restore-title">恢复账本？</h2>
        <p class="restore-copy">恢复会覆盖当前账本，不会合并。</p>
        <div class="restore-counts">
          <div><span>备份账单</span><strong>{{ backupTransactionCount }} 笔</strong></div>
          <div><span>备份退款</span><strong>{{ pendingBackup.refunds.length }} 笔</strong></div>
          <div><span>备份分类</span><strong>{{ backupCategoryCount }} 个</strong></div>
          <div><span>备份借出款</span><strong>{{ backupLoanCount }} 笔</strong></div>
          <div><span>备份归还</span><strong>{{ backupRepaymentCount }} 笔</strong></div>
          <div v-if="categoryPlan?.missing.length">
            <span>另补齐默认分类</span><strong>{{ categoryPlan.missing.length }} 个</strong>
          </div>
          <div><span>当前账单</span><strong>{{ currentTransactionCount }} 笔</strong></div>
          <div><span>当前退款</span><strong>{{ currentRefundCount }} 笔</strong></div>
        </div>
        <p v-for="item in categoryPlan?.conflicts" :key="item.id" class="restore-warning">
          「{{ item.name }}」的默认 ID 已被占用，将保留备份中的原分类。
        </p>
        <p v-if="pendingEmpty" class="restore-warning">此备份不包含任何账单，恢复后将清空当前账本数据。</p>
        <label v-if="pendingEmpty" class="restore-check">
          <input v-model="emptyConfirmed" type="checkbox" :disabled="restoring" />
          <span>我确认要清空当前账本</span>
        </label>
        <p v-if="errorMessage" class="restore-error">{{ errorMessage }}</p>
        <div class="restore-actions">
          <button type="button" class="dialog-button dialog-button-secondary" :disabled="restoring" @click="cancelRestore">取消</button>
          <button type="button" class="dialog-button dialog-button-danger" :disabled="!canConfirm" @click="confirmRestore">{{ restoring ? '恢复中…' : '确认恢复' }}</button>
        </div>
      </section>
    </div>
  </Teleport>
  <CategoryManager v-if="categoryManagerOpen" @closed="categoryManagerOpen = false" />
  <BirthdayVideoManager :open="videoManagerOpen" @close="closeVideoManager" @finish-later="finishBirthdayPreparation" />
</template>
<style scoped>
/* 设置页统一改用设计令牌：同一张卡片内的行由统一发丝线分隔，旧 base.css 的 first-of-type 圆角和白线不再命中。 */
.settings-page > .cl-eyebrow { margin-bottom: var(--cl-space-1); }
.settings-group {
  display: grid;
  gap: var(--cl-space-3);
  margin: var(--cl-space-6) 0 0;
}
.settings-group > h2 {
  margin: 0;
  padding-inline: var(--cl-space-1);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: 0.04em;
}
.settings-card {
  overflow: hidden;
  border: var(--cl-hairline) solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
}
.settings-card .setting-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-3);
  inline-size: 100%;
  min-height: 64px;
  margin: 0;
  padding: var(--cl-space-3) var(--cl-space-4);
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--cl-text-1);
  text-align: left;
}
.settings-card .setting-row + .setting-row { border-block-start: var(--cl-hairline) solid var(--cl-line); }
.settings-card .setting-row > span { display: grid; flex: 1 1 auto; gap: 2px; min-inline-size: 0; }
.settings-card .setting-row strong {
  display: block;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-subhead);
  line-height: var(--cl-lh-subhead);
  font-weight: var(--cl-weight-semibold);
}
.settings-card .setting-row small {
  display: block;
  margin: 0;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}
.settings-card .setting-row b {
  flex: none;
  color: var(--cl-text-4);
  font-size: var(--cl-fs-title-3);
  line-height: 1;
  font-weight: var(--cl-weight-regular);
}
.feature-toggle-row { cursor: pointer; }
.settings-card .setting-row:active { background: var(--cl-fill-1); }
.settings-card .file-row:focus-within { outline: 2px solid var(--cl-accent); outline-offset: -2px; }
@media (hover: hover) {
  .settings-card .setting-row:hover { background: var(--cl-fill-1); }
}
.notice {
  margin: var(--cl-space-4) 0 0;
  padding: var(--cl-space-3) var(--cl-space-4);
  border: var(--cl-hairline) solid var(--cl-accent-soft-border);
  border-radius: var(--cl-radius-md);
  background: var(--cl-accent-soft);
  color: var(--cl-text-2);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}
.notice-error { border-color: var(--cl-danger); background: var(--cl-danger-soft); color: var(--cl-danger); }
.settings-footnote {
  margin: var(--cl-space-7) var(--cl-space-4) 0;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-caption);
  line-height: 1.65;
  text-align: center;
}
.restore-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 22px;
  padding-top: calc(22px + env(safe-area-inset-top));
  padding-bottom: calc(22px + env(safe-area-inset-bottom));
  background: rgba(24, 26, 22, .38);
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
}
.restore-dialog {
  width: min(100%, 360px);
  max-height: calc(100vh - 44px);
  max-height: calc(100dvh - 44px);
  overflow-y: auto;
  background: #fff;
  color: var(--ink);
  border-radius: 20px;
  padding: 22px 20px 18px;
  box-shadow: 0 24px 70px rgba(20, 24, 18, .22);
}
.restore-eyebrow { margin: 0 0 6px; font-size: 9px; letter-spacing: 1.2px; color: var(--muted); }
.restore-dialog h2 { margin: 0 0 8px; font-size: 19px; letter-spacing: -.4px; font-weight: 650; }
.restore-copy { margin: 0; font-size: 13px; line-height: 1.55; color: var(--muted); }
.restore-counts { display: grid; gap: 8px; margin: 16px 0 14px; padding: 12px 13px; border-radius: 12px; background: #f4f4ef; }
.restore-counts div { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 12px; color: var(--muted); }
.restore-counts strong { color: var(--ink); font-size: 13px; font-weight: 600; white-space: nowrap; }
.restore-warning { margin: 0 0 10px; padding: 10px 11px; border-radius: 10px; background: #f6e9e5; color: #9a4f43; font-size: 12px; line-height: 1.5; }
.restore-check { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 14px; font-size: 12px; line-height: 1.45; color: var(--ink); }
.restore-check input { width: 16px; height: 16px; margin: 1px 0 0; accent-color: #a45c4f; flex-shrink: 0; }
.restore-error { margin: 0 0 12px; color: #a45c4f; font-size: 12px; line-height: 1.5; }
.restore-actions { display: flex; gap: 10px; margin-top: 4px; }
.dialog-button { flex: 1; min-height: 44px; padding: 0 12px; border: 0; border-radius: 12px; font-size: 15px; font-weight: 600; }
.dialog-button:disabled { opacity: .4; cursor: not-allowed; }
.dialog-button-secondary { background: #f0f0eb; color: var(--ink); }
.dialog-button-danger { background: #a45c4f; color: #fff; }
.dialog-button-secondary:active:not(:disabled), .dialog-button-danger:active:not(:disabled) { transform: scale(.98); }
@media (prefers-color-scheme: dark) {
  .restore-dialog { background: #222620; }
  .restore-counts { background: #2b2f29; }
  .restore-warning { background: #3a2a28; color: #e0a99e; }
  .restore-error { color: #e0a99e; }
  .dialog-button-secondary { background: #2c302a; color: #eceee8; }
  .dialog-button-danger { background: #d99182; color: #171916; }
  .restore-check input { accent-color: #d99182; }
}
</style>
