<script setup lang="ts">
import { liveQuery } from 'dexie'
import { categoryIntegrity, db, reconcileCategories, STALE_DATABASE_MESSAGE } from './repositories/db'
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import AppTabBar from './components/AppTabBar.vue'
import AppTopBar from './components/AppTopBar.vue'
import MonthStepper from './components/MonthStepper.vue'
import BirthdayExperience from './components/birthday/BirthdayExperience.vue'
import { useBirthdayEasterEgg } from './composables/useBirthdayEasterEgg'
import { useBirthdayVideoSource } from './composables/useBirthdayVideoSource'
import { birthdayMedia } from './config/birthday-media'
import { BIRTHDAY_AUTO_SHOWN_KEY, BIRTHDAY_DATE } from './domain/birthday'
import { birthdayVideoRepository } from './repositories/birthday-video'
import { provideHeaderMonth } from './composables/useHeaderMonth'
import { requestApplicationUpdate, subscribeLedgerSync } from './services/ledger-sync'
import { settingsRepository } from './repositories/settings'
import QuickAddMenu from './components/QuickAddMenu.vue'

const integrityWarning = ref('')
const stale = ref(false)
function stopWriting() {
  stale.value = true
}
db.on('versionchange', stopWriting)
// 只让订阅和页面保留简短提示。诊断导出仍包含全部逐条问题。
const integrityCheck = liveQuery(async () => {
  const { warnings, safe } = await categoryIntegrity()
  const warning =
    warnings.length > 1
      ? `共 ${warnings.length} 项数据提示。${warnings[0].replace(/。$/, '')}。详情请在设置中导出诊断备份。`
      : (warnings[0] ?? '')
  return { warning, safe }
}).subscribe({
  next({ warning, safe }) {
    integrityWarning.value = warning
    if (safe.length && !stale.value) {
      void reconcileCategories().catch(() => {
        integrityWarning.value = '默认分类未能补齐，请保留当前数据并重新打开账本。'
      })
    }
  },
  error() {
    integrityWarning.value = '无法核对账单分类，请保留当前数据并重试。'
  },
})
onUnmounted(() => {
  db.on.versionchange.unsubscribe(stopWriting)
  integrityCheck.unsubscribe()
})

const route = useRoute()
const router = useRouter()
const scrollRef = ref<HTMLElement | null>(null)

/** 记账 Sheet 打开时隐藏顶部品牌胶囊、月份胶囊与 TabBar（1.4.4 P2：由路由元信息决定） */
const isBare = computed(() => Boolean(route.meta.overlay))

/** 顶栏月份胶囊只在「确实有月份语境」的页面出现（账本、统计）；其余页面只显示品牌胶囊 */
const showMonth = computed(() => !isBare.value && (route.path === '/' || route.path === '/statistics'))

/* 壳与页面共享的月份状态：页面 inject 后自行 watch 重新加载，壳只负责展示与切换 */
const headerMonth = provideHeaderMonth()
const headerMonthValue = headerMonth.month

/* 空账本时隐藏 FAB（LedgerView 会把空态写进来），避免两个等价主操作 */
const ledgerEmpty = ref(false)
provide('ledgerEmpty', ledgerEmpty)
const loanManagementEnabled = ref(false)
const quickAddOpen = ref(false)
const showFab = computed(() => route.path !== '/import' && (!(route.path === '/' && ledgerEmpty.value) || loanManagementEnabled.value))
async function refreshLoanFeature() {
  try { loanManagementEnabled.value = await settingsRepository.getLoanManagementEnabled() }
  catch { loanManagementEnabled.value = false }
}
async function openQuickAdd() {
  await refreshLoanFeature()
  if (loanManagementEnabled.value) quickAddOpen.value = true
  else void router.push('/record')
}

/* ---- 生日彩蛋：日期、视频就绪度与展示标记分开；只在账本首页满足全部条件时自动展示 ---- */
const devBirthdayPreview = ref(false)
/* matched 为空时是 Router 尚未完成初始解析的 START_LOCATION（其 path 也是 /），不能误当首页。 */
const isLedgerHome = () => route.matched.length > 0 && route.path === '/'
const birthdayReadinessOptions = {
  hasReadyVideo: async () => (await birthdayVideoRepository.getReadiness()) === 'ready',
  isHome: isLedgerHome,
}
const {
  birthdayOpen,
  giftVisible: birthdayGiftVisible,
  archiveVisible: birthdayArchiveVisible,
  openGift: openBirthdayGift,
  closeGift: closeBirthday,
  refresh: refreshBirthday,
  deferUntilNextOpen: deferBirthdayAutoShow,
} = useBirthdayEasterEgg(import.meta.env.DEV ? {
  ...birthdayReadinessOptions,
  // 仅开发构建：通过测试入口注入“今天的生日时钟”，正式日期不需要改。
  now: () => devBirthdayPreview.value ? new Date(`${BIRTHDAY_DATE}T12:00:00+08:00`) : new Date(),
} : birthdayReadinessOptions)
provide('birthdayGiftVisible', birthdayGiftVisible)
provide('birthdayArchiveVisible', birthdayArchiveVisible)
provide('openBirthdayGift', openBirthdayGift)
/* 设置里「完成准备，下次打开时展示」：仅抑制当前前台会话，不写已展示标记。 */
provide('deferBirthdayAutoShow', deferBirthdayAutoShow)
const { status: birthdayVideoStatus, url: birthdayVideoUrl } = useBirthdayVideoSource(birthdayOpen, {
  getVideo: () => birthdayVideoRepository.get(),
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
})

/* 仅 DEV 注入：设置页的「生日彩蛋测试」可绕过系统日期，清除标记后直接打开完整流程。 */
if (import.meta.env.DEV) {
  provide('openBirthdayPreview', () => {
    devBirthdayPreview.value = true
    try {
      window.localStorage.removeItem(BIRTHDAY_AUTO_SHOWN_KEY)
      window.sessionStorage.removeItem(BIRTHDAY_AUTO_SHOWN_KEY)
    } catch { /* 存储不可用时仍可由当前页面预览 */ }
    refreshBirthday()
    openBirthdayGift()
  })
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function onBrandClick() {
  // 已在首页：滚动到顶部，不重新加载；在别的页面：交给 RouterLink 正常跳转
  if (route.path !== '/') return
  scrollRef.value?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

/* 页面切换时把唯一滚动容器复位（内层滚动不会像 document 那样自动归零）。
   Sheet 只是覆盖层：进出 /record 时账本页常驻，保持原滚动位置，不复位。 */
watch(
  () => route.path,
  (to, from) => {
    if (to.startsWith('/record') || from.startsWith('/record')) return
    scrollRef.value?.scrollTo({ top: 0 })
  },
)

/* ---- PWA 更新提示：机制不变，只换外观 ---- */
const updating = ref(false)
const updateError = ref('')

const { needRefresh, updateServiceWorker } = useRegisterSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void registration.update().catch(() => undefined)
    })
  },
  onRegisterError(error) {
    console.error('Service Worker registration failed:', error)
    updateError.value = '离线服务初始化失败，请刷新页面'
  },
})

async function applyUpdate() {
  if (updating.value) return
  if (!(await requestApplicationUpdate())) {
    updateError.value = '请先保存或放弃当前页面及其它标签页中的未保存内容，再更新应用'
    return
  }
  updating.value = true
  updateError.value = ''
  const timer = window.setTimeout(() => {
    if (!updating.value) return
    updating.value = false
    updateError.value = '更新未完成，请手动刷新页面'
  }, 8000)
  try {
    // prompt 模式：通知 waiting 的 SW 跳过等待，接管后由插件触发一次页面刷新
    await updateServiceWorker(true)
  } catch (error) {
    window.clearTimeout(timer)
    updating.value = false
    console.error('Service Worker update failed:', error)
    updateError.value = '更新失败，请稍后重试'
  }
}

let stopLoanSync: (() => void) | undefined
onMounted(() => {
  void refreshLoanFeature()
  stopLoanSync = subscribeLedgerSync((event) => {
    if (event.kind === 'mutation' || event.kind === 'restore') void refreshLoanFeature()
  })
})
onUnmounted(() => stopLoanSync?.())
</script>

<template>
  <div class="cl-app">
    <AppTopBar v-if="!isBare" @brand="onBrandClick">
      <template #month>
        <MonthStepper
          v-if="showMonth"
          :model-value="headerMonthValue"
          @update:model-value="headerMonth.set"
          @current="headerMonth.reset"
        />
      </template>
    </AppTopBar>

    <main ref="scrollRef" class="cl-scroll">
      <div class="cl-page">
        <p v-if="integrityWarning" class="cl-update-banner" role="alert">{{ integrityWarning }}</p>
        <RouterView />
      </div>
    </main>

    <div v-if="!isBare" class="cl-tabbar-fade" aria-hidden="true" />
    <AppTabBar v-if="!isBare" :show-fab="showFab" @add="openQuickAdd" />
    <QuickAddMenu v-if="quickAddOpen" @close="quickAddOpen = false" />

    <div class="cl-overlay-host">
      <div v-if="stale" class="cl-update-banner" role="alert">{{ STALE_DATABASE_MESSAGE }}</div>
      <div v-else-if="needRefresh || updateError" class="cl-update-banner" role="status" aria-live="polite">
        <span>{{ updateError || '新版本已准备就绪' }}</span>
        <button v-if="needRefresh" :disabled="updating" @click="applyUpdate">
          {{ updateError ? '重试' : updating ? '更新中…' : '立即更新' }}
        </button>
      </div>
    </div>

    <BirthdayExperience
      v-if="birthdayOpen"
      :video-url="birthdayVideoUrl"
      :video-source-status="birthdayVideoStatus"
      :photo-url="birthdayMedia.photoUrl"
      :archived="birthdayArchiveVisible"
      @close="closeBirthday"
    />
  </div>
</template>

<style scoped>
.cl-update-banner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: var(--cl-space-4);
  max-width: 100%;
  overflow-wrap: anywhere;
  padding: var(--cl-space-3) var(--cl-space-4);
  border-radius: var(--cl-radius-sm);
  background: var(--cl-text-1);
  color: var(--cl-bg);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  box-shadow: var(--cl-shadow-2);
}

.cl-update-banner button {
  flex: none;
  min-width: var(--cl-hit-min);
  min-height: var(--cl-hit-min);
  margin-block: calc(var(--cl-space-2) * -1);
  padding-inline: var(--cl-space-2);
  border-radius: var(--cl-radius-xs);
  color: var(--cl-bg);
  font-weight: var(--cl-weight-semibold);
}

.cl-update-banner button:disabled {
  opacity: 0.6;
}
</style>
