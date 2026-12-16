<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import BottomSheet from '../BottomSheet.vue'
import {
  formatBirthdayVideoDuration,
  formatBirthdayVideoSize,
  getBirthdayVideoFormat,
  isLikelyVideoFile,
  type BirthdayVideoMetadata,
} from '../../domain/birthday-video'
import { birthdayVideoRepository } from '../../repositories/birthday-video'
import { importBirthdayVideo, type BirthdayVideoImportStage } from '../../services/birthday-video-import'

const props = withDefaults(defineProps<{ open: boolean; teleport?: boolean }>(), { teleport: true })
const emit = defineEmits<{ close: []; changed: []; 'finish-later': [] }>()

const STAGE_LABELS: Record<BirthdayVideoImportStage, string> = {
  checking: '正在检查存储空间…',
  reading: '正在读取视频信息…',
  saving: '正在保存到本机…',
  verifying: '正在确认保存结果…',
}

const fileInput = ref<HTMLInputElement | null>(null)
const previewVideo = ref<HTMLVideoElement | null>(null)
const loading = ref(false)
const busy = ref(false)
const removing = ref(false)
const previewLoading = ref(false)
const importStage = ref<BirthdayVideoImportStage>('checking')
const importFileName = ref('')
const importFileSize = ref(0)
const meta = ref<BirthdayVideoMetadata | null>(null)
const errorMessage = ref('')
const successMessage = ref('')
// File 是带原生品牌检查的 Blob：必须用 shallowRef，防止响应式 Proxy 影响 IDB/Safari。
const pendingFile = shallowRef<File | null>(null)
const retryFile = shallowRef<File | null>(null)
const confirmAction = ref<'replace' | 'delete' | null>(null)
const previewOpen = ref(false)
const previewUrl = ref('')
const previewError = ref('')
let loadToken = 0
let previewToken = 0

const stageLabel = computed(() => STAGE_LABELS[importStage.value])
const pendingFormat = computed(() => (pendingFile.value ? getBirthdayVideoFormat(pendingFile.value) : 'other'))
const storageStatusLabel = computed(() => {
  if (loading.value) return '正在检查本地存储…'
  return meta.value ? '已保存到本机，可离线播放' : '尚未保存本地视频'
})

function formatImportedAt(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}

function formatMetaLine(info: BirthdayVideoMetadata): string {
  const format = info.format === 'mp4' ? 'MP4' : info.format === 'mov' ? 'MOV' : '其他格式'
  const duration = info.durationSeconds ? formatBirthdayVideoDuration(info.durationSeconds) : ''
  return [format, formatBirthdayVideoSize(info.size), duration].filter(Boolean).join(' · ')
}

async function refreshMetadata(): Promise<void> {
  const token = ++loadToken
  loading.value = true
  try {
    const next = await birthdayVideoRepository.getMetadata()
    if (token !== loadToken) return
    meta.value = next
  } catch {
    if (token !== loadToken) return
    errorMessage.value = '读取本机视频信息失败，请重试。'
  } finally {
    if (token === loadToken) loading.value = false
  }
}

function openPicker(): void {
  if (busy.value || removing.value) return
  fileInput.value?.click()
}

function askReplace(): void {
  successMessage.value = ''
  errorMessage.value = ''
  pendingFile.value = null
  confirmAction.value = 'replace'
}

function confirmReplace(): void {
  confirmAction.value = null
  retryFile.value = null
  openPicker()
}

function askDelete(): void {
  successMessage.value = ''
  errorMessage.value = ''
  confirmAction.value = 'delete'
}

function cancelConfirm(): void {
  confirmAction.value = null
}

function cancelPending(): void {
  pendingFile.value = null
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  try { input.value = '' } catch { /* 某些 WebView 清空文件输入会抛错，不影响已拿到的 File */ }
  if (!file) return
  successMessage.value = ''
  errorMessage.value = ''
  confirmAction.value = null
  retryFile.value = null
  if (!isLikelyVideoFile(file)) {
    pendingFile.value = null
    errorMessage.value = '请选择视频文件（MP4 或 MOV）。'
    return
  }
  if (getBirthdayVideoFormat(file) !== 'mp4') {
    pendingFile.value = file
    return
  }
  pendingFile.value = null
  await startImport(file)
}

function confirmPendingImport(): void {
  const file = pendingFile.value
  pendingFile.value = null
  if (file) void startImport(file)
}

async function startImport(file: File): Promise<void> {
  if (busy.value) return
  busy.value = true
  errorMessage.value = ''
  successMessage.value = ''
  retryFile.value = null
  importFileName.value = file.name
  importFileSize.value = file.size
  importStage.value = 'checking'
  try {
    const next = await importBirthdayVideo(file, {
      onStage: (stage) => { if (busy.value) importStage.value = stage },
    })
    meta.value = next
    successMessage.value = '已保存到本机，可以离线播放了。'
    emit('changed')
  } catch (error) {
    retryFile.value = file
    errorMessage.value = error instanceof Error && error.message ? error.message : '导入失败，请重试。'
  } finally {
    busy.value = false
  }
}

function retryImport(): void {
  const file = retryFile.value
  if (file) void startImport(file)
}

async function confirmDelete(): Promise<void> {
  if (removing.value) return
  removing.value = true
  errorMessage.value = ''
  try {
    await birthdayVideoRepository.remove()
    meta.value = null
    confirmAction.value = null
    pendingFile.value = null
    retryFile.value = null
    successMessage.value = '已删除本地视频，原照片图库不受影响。'
    emit('changed')
  } catch {
    errorMessage.value = '删除本地视频失败，请重试。'
  } finally {
    removing.value = false
  }
}

function releasePreviewUrl(): void {
  if (!previewUrl.value) return
  try { URL.revokeObjectURL(previewUrl.value) } catch { /* 已释放 */ }
  previewUrl.value = ''
}

function closePreview(): void {
  previewToken += 1
  previewLoading.value = false
  try { previewVideo.value?.pause() } catch { /* 未开始播放 */ }
  previewOpen.value = false
  previewError.value = ''
  releasePreviewUrl()
}

async function openPreview(): Promise<void> {
  if (busy.value || previewLoading.value) return
  const token = ++previewToken
  previewError.value = ''
  successMessage.value = ''
  previewLoading.value = true
  try {
    const record = await birthdayVideoRepository.get()
    if (token !== previewToken) return
    if (!record) {
      meta.value = null
      errorMessage.value = '本机视频不存在了，请重新导入。'
      return
    }
    releasePreviewUrl()
    previewUrl.value = URL.createObjectURL(record.blob)
    previewOpen.value = true
    await nextTick()
    if (token !== previewToken) return
    const played = previewVideo.value?.play()
    if (played && typeof played.catch === 'function') played.catch(() => undefined)
  } catch {
    if (token === previewToken) {
      previewOpen.value = false
      releasePreviewUrl()
      errorMessage.value = '读取本地视频失败，请重新导入或重试。'
    }
  } finally {
    if (token === previewToken) previewLoading.value = false
  }
}

function onPreviewError(): void {
  previewError.value = '这个视频无法在这台设备上播放，建议导入 MP4（H.264 + AAC）后重试。'
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      closePreview()
      pendingFile.value = null
      retryFile.value = null
      confirmAction.value = null
      successMessage.value = ''
      errorMessage.value = ''
      void refreshMetadata()
    } else {
      closePreview()
      pendingFile.value = null
      confirmAction.value = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  loadToken += 1
  previewToken += 1
  closePreview()
})
</script>

<template>
  <BottomSheet
    :open="open"
    title="生日彩蛋管理"
    variant="form"
    :busy="busy || removing"
    :teleport="teleport"
    @close="emit('close')"
  >
    <div class="cl-bvm">
      <input
        ref="fileInput"
        class="cl-bvm-file-input"
        type="file"
        accept="video/mp4,video/quicktime,video/*,.mp4,.mov"
        tabindex="-1"
        aria-hidden="true"
        @change="onFileChange"
      />

      <!-- 预览：仍在同一个 Sheet 内，返回后回到管理 -->
      <section v-if="previewOpen" class="cl-bvm-preview" aria-label="生日视频预览">
        <button class="cl-button cl-button--ghost cl-bvm-back" type="button" data-bvm-action="close-preview" @click="closePreview">‹ 返回管理</button>
        <p class="cl-bvm-preview-name">{{ meta?.fileName }}</p>
        <p v-if="previewError" class="cl-bvm-notice cl-bvm-notice--error" role="alert">{{ previewError }}</p>
        <div class="cl-bvm-player-wrap">
          <video
            ref="previewVideo"
            class="cl-bvm-player"
            :src="previewUrl || undefined"
            controls
            playsinline
            preload="metadata"
            @error="onPreviewError"
          />
        </div>
        <p class="cl-bvm-hint">这里播放的是本机保存的副本，删除照片图库里的原片不会影响它。</p>
      </section>

      <!-- 导入进行中：显示阶段，不伪造百分比 -->
      <section v-else-if="busy" class="cl-bvm-busy" aria-live="polite">
        <p class="cl-bvm-busy-title">{{ stageLabel }}</p>
        <p class="cl-bvm-busy-file">{{ importFileName }} · {{ formatBirthdayVideoSize(importFileSize) }}</p>
        <div class="cl-bvm-progress" role="progressbar" aria-label="视频导入进度" :aria-valuetext="stageLabel">
          <span class="cl-bvm-progress-fill"></span>
        </div>
        <p class="cl-bvm-busy-copy">请保持应用在前台。视频较大时可能需要一点时间。</p>
      </section>

      <!-- MOV / 其他格式的兼容性确认 -->
      <section v-else-if="pendingFile" class="cl-bvm-confirm" aria-labelledby="cl-bvm-compat-title">
        <p class="cl-bvm-eyebrow">FORMAT CHECK</p>
        <h3 id="cl-bvm-compat-title" class="cl-bvm-confirm-title">{{ pendingFormat === 'mov' ? '这是一个 MOV 视频' : '这种格式可能无法在 iPhone 上播放' }}</h3>
        <p class="cl-bvm-confirm-copy">
          <template v-if="pendingFormat === 'mov'">MOV 在 iPhone 上通常可以播放，但兼容性不如 MP4（H.264 + AAC）。如果预览失败，请转成 MP4 后再重新导入。</template>
          <template v-else>当前优先支持 MP4（H.264 + AAC）。其他格式即使保存成功，也可能无法播放或没有声音；建议先转成 MP4 再导入。</template>
        </p>
        <div class="cl-bvm-pending-file">
          <strong>{{ pendingFile.name }}</strong>
          <span>{{ formatBirthdayVideoSize(pendingFile.size) }}</span>
        </div>
        <div class="cl-bvm-confirm-actions">
          <button class="cl-button cl-button--ghost" type="button" data-bvm-action="cancel-import" @click="cancelPending">取消</button>
          <button class="cl-button cl-button--primary" type="button" data-bvm-action="confirm-import" @click="confirmPendingImport">仍要导入</button>
        </div>
      </section>

      <!-- 已存在视频时，先确认再选择新文件 -->
      <section v-else-if="confirmAction === 'replace'" class="cl-bvm-confirm" aria-labelledby="cl-bvm-replace-title">
        <p class="cl-bvm-eyebrow">REPLACE VIDEO</p>
        <h3 id="cl-bvm-replace-title" class="cl-bvm-confirm-title">重新导入并替换当前视频？</h3>
        <p class="cl-bvm-confirm-copy">新的视频会替换本机保存的「{{ meta?.fileName }}」。照片图库里的原视频不会受影响。</p>
        <div class="cl-bvm-confirm-actions">
          <button class="cl-button cl-button--ghost" type="button" data-bvm-action="cancel-replace" @click="cancelConfirm">取消</button>
          <button class="cl-button cl-button--primary" type="button" data-bvm-action="confirm-reimport" @click="confirmReplace">选择新视频</button>
        </div>
      </section>

      <section v-else-if="confirmAction === 'delete'" class="cl-bvm-confirm" aria-labelledby="cl-bvm-delete-title">
        <p class="cl-bvm-eyebrow">DELETE LOCAL VIDEO</p>
        <h3 id="cl-bvm-delete-title" class="cl-bvm-confirm-title">删除本地保存的视频？</h3>
        <p class="cl-bvm-confirm-copy">只会删除这台设备里的副本，照片图库里的原视频不受影响。需要时可以重新导入。</p>
        <div class="cl-bvm-confirm-actions">
          <button class="cl-button cl-button--ghost" type="button" data-bvm-action="cancel-delete" :disabled="removing" @click="cancelConfirm">取消</button>
          <button class="cl-button cl-button--danger" type="button" data-bvm-action="confirm-delete" :disabled="removing" @click="confirmDelete">{{ removing ? '删除中…' : '确认删除' }}</button>
        </div>
      </section>

      <!-- 管理主界面 -->
      <template v-else>
        <header class="cl-bvm-head">
          <p class="cl-bvm-lead">用于准备生日当天的短片素材：导入、预览、替换或删除都在这里完成。生日当天只会播放，不会出现这些管理操作。文件不会上传，也不会进入账本。</p>
        </header>

        <p class="cl-bvm-storage" :class="{ 'is-ready': meta && !loading }" role="status">
          <span class="cl-bvm-storage-dot" aria-hidden="true"></span>
          <span class="cl-bvm-storage-label">本地存储状态</span>
          <strong class="cl-bvm-storage-value">{{ storageStatusLabel }}</strong>
        </p>

        <div v-if="successMessage" class="cl-bvm-notice cl-bvm-notice--success" role="status">{{ successMessage }}</div>
        <div v-if="errorMessage" class="cl-bvm-notice cl-bvm-notice--error" role="alert">
          <span>{{ errorMessage }}</span>
          <button v-if="retryFile" class="cl-bvm-inline-retry" type="button" data-bvm-action="retry-import" :disabled="busy" @click="retryImport">重试导入</button>
        </div>

        <div v-if="loading" class="cl-bvm-loading" role="status">正在检查本机视频…</div>

        <template v-else-if="meta">
          <article class="cl-bvm-card" aria-label="已保存的生日视频">
            <div class="cl-bvm-file-row">
              <span class="cl-bvm-file-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8.5 6v12l9-6z" /></svg>
              </span>
              <div class="cl-bvm-file-copy">
                <p class="cl-bvm-file-name">{{ meta.fileName }}</p>
                <p class="cl-bvm-file-meta">{{ formatMetaLine(meta) }}</p>
              </div>
            </div>
            <p v-if="meta.format === 'mov'" class="cl-bvm-warn">当前是 MOV 视频；iPhone 通常可以播放，但兼容性不如 MP4（H.264 + AAC）。如果预览失败，请转成 MP4 后重新导入。</p>
            <p v-if="formatImportedAt(meta.importedAt)" class="cl-bvm-imported">导入于 {{ formatImportedAt(meta.importedAt) }}</p>
            <div class="cl-bvm-actions">
              <button class="cl-button cl-button--primary cl-bvm-wide" type="button" data-bvm-action="preview-video" :disabled="previewLoading" @click="openPreview">{{ previewLoading ? '准备预览…' : '预览视频' }}</button>
              <div class="cl-bvm-secondary-actions">
                <button class="cl-button cl-button--ghost" type="button" data-bvm-action="reimport" @click="askReplace">重新导入</button>
                <button class="cl-button cl-button--ghost cl-bvm-danger" type="button" data-bvm-action="delete-video" @click="askDelete">删除本地视频</button>
              </div>
            </div>
          </article>
          <button class="cl-button cl-button--ghost cl-bvm-wide cl-bvm-later" type="button" data-bvm-action="finish-later" :disabled="busy || removing" @click="emit('finish-later')">完成准备，下次打开时展示</button>
          <p class="cl-bvm-hint">只保存在此浏览器/主屏幕应用的本地存储中；不要清理浏览器网站数据，否则视频会被一起清除。</p>
        </template>

        <template v-else>
          <div class="cl-bvm-empty">
            <span class="cl-bvm-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m10 9.5 5 2.5-5 2.5z" /></svg>
            </span>
            <p class="cl-bvm-empty-title">还没有本地视频</p>
            <p class="cl-bvm-empty-copy">从照片图库选择一段竖屏视频，保存后即使删除原片或离线也能播放。</p>
            <button class="cl-button cl-button--primary cl-bvm-wide" type="button" data-bvm-action="select-video" @click="openPicker">选择视频</button>
          </div>
          <p class="cl-bvm-hint">建议使用 MP4（H.264 + AAC）。选择只读取视频副本，不会删除或移动照片图库中的原片。</p>
        </template>
      </template>
    </div>
  </BottomSheet>
</template>

<style scoped>
.cl-bvm {
  display: grid;
  gap: var(--cl-space-4);
  padding-top: var(--cl-space-2);
  color: var(--cl-text-1);
}

.cl-bvm-file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.cl-bvm-lead {
  margin: 0;
  color: var(--cl-text-3);
  font-size: var(--cl-fs-subhead);
  line-height: 1.65;
}

.cl-bvm-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-3);
  margin: 0;
  padding: var(--cl-space-3) var(--cl-space-4);
  border-radius: var(--cl-radius-md);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
}
.cl-bvm-notice--success { background: var(--cl-accent-soft); color: var(--cl-accent); }
.cl-bvm-notice--error { background: var(--cl-danger-soft); color: var(--cl-danger); }
.cl-bvm-storage { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cl-space-2); margin: 0; padding: var(--cl-space-3) var(--cl-space-4); border-radius: var(--cl-radius-md); background: var(--cl-fill-1); color: var(--cl-text-2); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.cl-bvm-storage-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--cl-text-4); }
.cl-bvm-storage-label { color: var(--cl-text-3); }
.cl-bvm-storage-value { min-width: 0; font-weight: var(--cl-weight-semibold); }
.cl-bvm-storage.is-ready { background: var(--cl-accent-soft); color: var(--cl-accent); }
.cl-bvm-storage.is-ready .cl-bvm-storage-dot { background: var(--cl-accent); }
.cl-bvm-storage.is-ready .cl-bvm-storage-label { color: inherit; }
.cl-bvm-inline-retry {
  flex: none;
  min-height: var(--cl-hit-min);
  margin-block: calc(var(--cl-space-2) * -1);
  padding-inline: var(--cl-space-2);
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: var(--cl-weight-semibold);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.cl-bvm-loading {
  padding: var(--cl-space-7) var(--cl-space-4);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-subhead);
  text-align: center;
}

.cl-bvm-empty {
  display: grid;
  justify-items: center;
  gap: var(--cl-space-3);
  padding: var(--cl-space-6) var(--cl-space-4);
  border: 1px dashed var(--cl-line-strong);
  border-radius: var(--cl-radius-lg);
  text-align: center;
}
.cl-bvm-empty-icon {
  display: grid;
  place-items: center;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
}
.cl-bvm-empty-title { margin: 0; font-size: var(--cl-fs-title-3); line-height: var(--cl-lh-title-3); font-weight: var(--cl-weight-semibold); }
.cl-bvm-empty-copy { max-width: 28em; margin: 0; color: var(--cl-text-3); font-size: var(--cl-fs-subhead); line-height: 1.65; text-wrap: pretty; }
.cl-bvm-empty .cl-bvm-wide { margin-top: var(--cl-space-2); }
.cl-bvm-wide { width: 100%; }
.cl-bvm-hint { margin: 0; color: var(--cl-text-4); font-size: var(--cl-fs-caption); line-height: var(--cl-lh-caption); text-wrap: pretty; }

.cl-bvm-card {
  display: grid;
  gap: var(--cl-space-3);
  padding: var(--cl-space-4);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-lg);
  background: var(--cl-bg);
}
.cl-bvm-file-row { display: flex; align-items: center; gap: var(--cl-space-3); min-width: 0; }
.cl-bvm-file-icon { display: grid; flex: none; place-items: center; width: 46px; height: 46px; border-radius: var(--cl-radius-md); background: var(--cl-accent-soft); color: var(--cl-accent); }
.cl-bvm-file-copy { min-width: 0; }
.cl-bvm-file-name { margin: 0; font-size: var(--cl-fs-headline); line-height: var(--cl-lh-headline); font-weight: var(--cl-weight-semibold); overflow-wrap: anywhere; }
.cl-bvm-file-meta { margin: 3px 0 0; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.cl-bvm-imported { margin: 0; color: var(--cl-text-4); font-size: var(--cl-fs-caption); line-height: var(--cl-lh-caption); }
.cl-bvm-warn { margin: 0; padding: var(--cl-space-2) var(--cl-space-3); border-radius: var(--cl-radius-sm); background: var(--cl-warn-soft); color: var(--cl-warn); font-size: var(--cl-fs-footnote); line-height: 1.55; }
.cl-bvm-actions { display: grid; gap: var(--cl-space-2); margin-top: var(--cl-space-2); }
.cl-bvm-secondary-actions { display: flex; justify-content: space-between; gap: var(--cl-space-2); }
.cl-bvm-secondary-actions .cl-button { flex: 1 1 0; padding-inline: var(--cl-space-2); }
.cl-bvm-danger { color: var(--cl-danger); }
.cl-bvm-danger:active { background: var(--cl-danger-soft); }

.cl-bvm-busy { display: grid; gap: var(--cl-space-3); padding: var(--cl-space-8) var(--cl-space-3); text-align: center; }
.cl-bvm-busy-title { margin: 0; font-family: var(--cl-bday-font-serif); font-size: var(--cl-fs-title-2); line-height: var(--cl-lh-title-2); font-weight: var(--cl-weight-semibold); }
.cl-bvm-busy-file { margin: 0; color: var(--cl-text-2); font-size: var(--cl-fs-subhead); line-height: 1.5; overflow-wrap: anywhere; }
.cl-bvm-busy-copy { max-width: 24em; margin: 0 auto; color: var(--cl-text-3); font-size: var(--cl-fs-footnote); line-height: 1.6; }
.cl-bvm-progress { height: 4px; margin: var(--cl-space-2) 0; overflow: hidden; border-radius: var(--cl-radius-pill); background: var(--cl-fill-1); }
.cl-bvm-progress-fill { display: block; width: 42%; height: 100%; border-radius: inherit; background: var(--cl-accent); }

.cl-bvm-confirm { display: grid; gap: var(--cl-space-3); padding-top: var(--cl-space-4); }
.cl-bvm-eyebrow { margin: 0; color: var(--cl-text-4); font-size: var(--cl-fs-caption-2); line-height: var(--cl-lh-caption-2); letter-spacing: .12em; }
.cl-bvm-confirm-title { margin: 0; font-family: var(--cl-bday-font-serif); font-size: var(--cl-fs-title-2); line-height: var(--cl-lh-title-2); font-weight: var(--cl-weight-semibold); text-wrap: balance; }
.cl-bvm-confirm-copy { margin: 0; color: var(--cl-text-2); font-size: var(--cl-fs-subhead); line-height: 1.7; }
.cl-bvm-pending-file { display: flex; align-items: baseline; justify-content: space-between; gap: var(--cl-space-3); padding: var(--cl-space-3) var(--cl-space-4); border-radius: var(--cl-radius-sm); background: var(--cl-fill-1); font-size: var(--cl-fs-footnote); line-height: var(--cl-lh-footnote); }
.cl-bvm-pending-file strong { min-width: 0; overflow-wrap: anywhere; font-weight: var(--cl-weight-semibold); }
.cl-bvm-pending-file span { flex: none; color: var(--cl-text-3); }
.cl-bvm-confirm-actions { display: flex; gap: var(--cl-space-3); margin-top: var(--cl-space-3); }
.cl-bvm-confirm-actions .cl-button { flex: 1 1 0; padding-inline: var(--cl-space-3); }

.cl-bvm-preview { display: grid; gap: var(--cl-space-3); }
.cl-bvm-back { justify-self: start; margin-inline-start: calc(var(--cl-space-3) * -1); }
.cl-bvm-preview-name { margin: 0; font-size: var(--cl-fs-headline); line-height: var(--cl-lh-headline); font-weight: var(--cl-weight-semibold); overflow-wrap: anywhere; }
.cl-bvm-player-wrap { overflow: hidden; border-radius: var(--cl-radius-md); background: var(--cl-bday-night); }
.cl-bvm-player { display: block; width: 100%; max-height: 62vh; background: var(--cl-bday-night); }

@media (prefers-reduced-motion: no-preference) {
  .cl-bvm-progress-fill { animation: cl-bvm-progress 1.25s var(--cl-bday-ease) infinite alternate; }
}
@keyframes cl-bvm-progress { from { transform: translateX(-25%); } to { transform: translateX(185%); } }

@media (max-width: 339px) {
  .cl-bvm-secondary-actions { flex-direction: column; }
}
</style>
