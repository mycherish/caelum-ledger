<script setup lang="ts">
import { warmRecordAudio, unlockRecordAudio, playRecordSound } from './services/record-sound'
import { liveQuery } from 'dexie'
import { categoryIntegrity, db, reconcileCategories, STALE_DATABASE_MESSAGE } from './repositories/db'
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import LedgerPane from './components/LedgerPane.vue'
import { useGestureGuide } from './composables/useGestureGuide'
import AppTabBar from './components/AppTabBar.vue'
import RecordSheet from './components/RecordSheet.vue'
import { RECORD_GESTURE_CONTEXT, type RecordGestureRequest } from './composables/useRecordGesture'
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
import { useShortcut } from './composables/useLedgerGestures'
import { usePageGestures } from './composables/usePageGestures'
import { provideLedgerSession } from './composables/useLedgerSession'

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

const session = provideLedgerSession(scrollRef)
const swipePages = useShortcut('pages')
const { compact, pager, pageDown, scrolling, onScroll, resetDock } = usePageGestures()
const { panes, current, progress, offset } = pager
function paneStyle(path: string) {
  if (!offset.value) return
  const base = current.value === path ? 0 : path === '/' ? -100 : 100
  return { transform: 'translate3d(calc(' + base + '% + ' + offset.value + 'px),0,0)' }
}
const { hidden, settingsFrom } = session
const showFab = computed(() => route.path !== '/import')
const sectionTitle = computed(() => {
  if (route.path === '/statistics') return '收支统计'
  if (route.path === '/settings') return '设置'
  return undefined
})
function leaveSettings() {
  if (window.history.state?.back === settingsFrom.value) router.back()
  else void router.replace(settingsFrom.value)
}
const protectedPage = computed(() => hidden.value && (
  ['/loans', '/statistics', '/import'].includes(route.path)
  || (isBare.value && Boolean(route.query.id || route.query.refundId))
))

/* ── Phase 2.1.3：常驻预挂载记账 Modal，真实点击手势内同步 showModal + focus 金额输入 ──
 * 路由挂载 RecordView/RecordSheet 需要先等路由 + 异步 load；届时 iOS 已过 user gesture 窗口。
 * 这里让 App 常驻一个 latent RecordSheet（金额表单预先在 closed dialog 中），FAB/空态/编辑入口
 * 在自己的 click 调用栈里直接 showModal()+focus()，随后才 router.push('/record') 同步 URL。
 * 直接访问 /record 深链没有手势上下文，仍由 RecordView 的路由板负责（DOM focus + 点击兜底）。 */
const gestureSheet = ref<InstanceType<typeof RecordSheet> | null>(null)
const gestureActive = ref(false)
const showGestureSheet = computed(() => gestureActive.value || !route.path.startsWith('/record'))

function openRecordFromGesture(options: RecordGestureRequest = {}): boolean {
  if (gestureActive.value) return true
  const sheet = gestureSheet.value
  if (!sheet) return false
  gestureActive.value = true
  session.recordFrom.value = route.path
  if (route.path === '/' && !options.editingId) {
    options = { ...options, initialDate: session.state(headerMonthValue.value).selectedDate }
  }
  const opened = sheet.openFromGesture(options)
  if (!opened) {
    gestureActive.value = false
    return false
  }
  if (!options.editingId) {
    unlockRecordAudio()
    playRecordSound('add')
  }
  const query: Record<string, string> = {}
  if (options.editingId) query.id = options.editingId
  if (options.refundId) query.refundId = options.refundId
  void router.push({ path: '/record', query })
  return true
}

const recordGesture = { active: gestureActive, sheet: gestureSheet, open: openRecordFromGesture }
provide(RECORD_GESTURE_CONTEXT, recordGesture)

function openQuickAdd() {
  if (openRecordFromGesture({})) return
  void router.push('/record')
}

function onGestureClosed() {
  if (gestureActive.value && !route.path.startsWith('/record')) gestureActive.value = false
}

/* 手势板由常驻实例关闭时，RecordSheet.onClosed 会返回来源页；这里等路由真正离开 /record 后
 * 再释放 active，避免路由板在同一帧重复挂载第二个 Sheet。浏览器返回没有先 close 的情况则补关常驻板。 */
watch(
  () => route.path,
  (to) => {
    if (!gestureActive.value || to.startsWith('/record')) return
    const sheet = gestureSheet.value
    if (sheet?.isOpen()) sheet.dismissAfterRouteLeave()
    else gestureActive.value = false
  },
)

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
  return document.documentElement.hasAttribute('data-reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function onBrandClick() {
  // 已在首页：滚动到顶部，不重新加载；在别的页面：交给 RouterLink 正常跳转
  if (route.path !== '/') return
  document.querySelector('.cl-scroll:not([inert])')?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

watch(() => route.path, (to, from) => {
  if (to === '/settings' && (from === '/' || from === '/statistics')) settingsFrom.value = from
}, { flush: 'post' })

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

let stopSessionSync: (() => void) | undefined
onMounted(() => {
  window.setTimeout(warmRecordAudio, 350)
  stopSessionSync = subscribeLedgerSync((event) => {
    if (event.kind === 'restore') session.reset()
  })
})
onUnmounted(() => stopSessionSync?.())
const { message, lift } = useGestureGuide(pager, computed(() =>
  birthdayOpen.value || stale.value || needRefresh.value || !!integrityWarning.value || !!updateError.value))
</script>

<template>
  <div class="cl-app" :class="{ 'cl-app--ledger': route.matched[0]?.path === '/', 'cl-app--overview': ['/statistics', '/settings'].includes(route.path) }">
    <AppTopBar
      v-if="!isBare" :settings="showMonth" :back="route.path === '/settings'"
      :ledger="route.path === '/'" :section-title="sectionTitle"
      @brand="onBrandClick" @back="leaveSettings"
    >
      <template #month>
        <MonthStepper
          v-if="showMonth"
          :model-value="headerMonthValue"
          :current="headerMonth.current.value"
          @update:model-value="headerMonth.set"
          @current="headerMonth.reset"
        />
      </template>
    </AppTopBar>

    <RouterView v-slot="{ Component }">
    <LedgerPane v-for="path in panes" :key="path" :inert="path !== current"
      :style="paneStyle(path)" :class="{ 'pane-layer': panes.length > 1 }"
      @scroll.passive="path === current && onScroll($event)"
      @wheel.passive="scrolling" @touchmove.passive="scrolling" @focusin="resetDock">
      <div class="cl-page" :class="{ 'quick-pages': swipePages }" @pointerdown="pageDown">
        <p v-if="integrityWarning" class="cl-update-banner" role="alert">{{ hidden ? '账本数据有异常，请在设置中核查。' : integrityWarning }}</p>
        <section v-if="path === current ? protectedPage : hidden && path === '/statistics'" class="cl-empty">
          <h2 class="cl-empty-title">金额已隐藏</h2>
          <p class="cl-empty-copy">显示金额后可查看{{ path === '/statistics' ? '收支图表和项目排行' : route.path === '/loans' ? '借贷明细' : isBare ? '账单详情' : '导入预览' }}。</p>
          <button type="button" class="cl-button cl-button--primary" @click="hidden = false">显示金额</button>
          <button v-if="isBare" type="button" class="cl-button" @click="router.replace('/')">返回账本</button>
        </section>
        <component v-else :is="path === current ? Component : router.resolve(path).matched[0]?.components?.default" />
      </div>
    </LedgerPane>
    </RouterView>

    <div v-if="!isBare" class="cl-tabbar-fade" aria-hidden="true" />
    <span v-if="showMonth" class="pager-dots" :style="{ '--phase': progress }" aria-hidden="true"><i /><i /></span>
    <span v-if="message" class="gesture-guide" role="status">{{ message }}</span>
    <AppTabBar v-if="!isBare" :progress="showMonth ? progress : undefined" :lift="lift" :compact="compact" @focusin="resetDock" :show-fab="showFab" @add="openQuickAdd" />

    <div class="cl-overlay-host">
      <div v-if="stale" class="cl-update-banner" role="alert">{{ STALE_DATABASE_MESSAGE }}</div>
      <div v-else-if="needRefresh || updateError" class="cl-update-banner" role="status" aria-live="polite">
        <span>{{ updateError || '新版本已准备就绪' }}</span>
        <button v-if="needRefresh" :disabled="updating" @click="applyUpdate">
          {{ updateError ? '重试' : updating ? '更新中…' : '立即更新' }}
        </button>
      </div>
    </div>

    <RecordSheet
      v-if="showGestureSheet"
      ref="gestureSheet"
      :latent="true"
      @closed="onGestureClosed"
    />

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

<style>
.quick-pages :is(.cl-day, .ledger-empty, .stats-overview, .stats-panel, .cl-empty) {
  touch-action: pan-y pinch-zoom;
}
.pane-layer { position: absolute; inset: 0; will-change: transform; }
.pager-dots {
  position: fixed;
  z-index: var(--cl-z-tabbar);
  left: 50%;
  bottom: calc(var(--cl-safe-bottom) + var(--cl-tabbar-inset) + var(--cl-tabbar-height) + 3px);
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  pointer-events: none;
  background: var(--cl-bg-elevated);
  padding: 4px 7px;
  border-radius: 20px;
}
.pager-dots i {
  width: calc(5px + var(--weight) * 13px);
  height: 5px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--cl-accent) calc(100% * var(--weight)), var(--cl-text-4));
}
.pager-dots i:first-child { --weight: calc(1 - var(--phase)); }
.pager-dots i:last-child { --weight: var(--phase); }
.gesture-guide {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: calc(var(--cl-safe-bottom) + var(--cl-tabbar-inset) + var(--cl-tabbar-height) + 24px);
  z-index: var(--cl-z-tabbar);
  pointer-events: none;
  white-space: nowrap;
  background: var(--cl-accent-fill);
  color: var(--cl-on-accent);
  border-radius: 24px;
  padding: 9px 16px;
  font-size: .875rem;
}
</style>
