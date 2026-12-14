<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import AppTabBar from './components/AppTabBar.vue'
import AppTopBar from './components/AppTopBar.vue'
import MonthStepper from './components/MonthStepper.vue'
import { provideHeaderMonth } from './composables/useHeaderMonth'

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
const showFab = computed(() => !(route.path === '/' && ledgerEmpty.value))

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
        <RouterView />
      </div>
    </main>

    <div v-if="!isBare" class="cl-tabbar-fade" aria-hidden="true" />
    <AppTabBar v-if="!isBare" :show-fab="showFab" @add="router.push('/record')" />

    <div class="cl-overlay-host">
      <div v-if="needRefresh || updateError" class="cl-update-banner" role="status" aria-live="polite">
        <span>{{ updateError || '新版本已准备就绪' }}</span>
        <button v-if="needRefresh" :disabled="updating" @click="applyUpdate">
          {{ updateError ? '重试' : updating ? '更新中…' : '立即更新' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cl-update-banner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: var(--cl-space-4);
  max-width: 100%;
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
