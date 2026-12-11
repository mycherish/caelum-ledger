<script setup lang="ts">
import { computed, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useRegisterSW } from 'virtual:pwa-register/vue'

const route = useRoute()
const homeUrl = import.meta.env.BASE_URL
const active = computed(() => route.path === '/record' ? '/' : route.path)
const isRecord = computed(() => route.path === '/record')
const ledgerEmpty = ref(false)
provide('ledgerEmpty', ledgerEmpty)
const showAddTab = computed(() => !(route.path === '/' && ledgerEmpty.value))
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
  <div :class="['app-shell', { 'record-mode': isRecord }]">
    <header v-if="!isRecord" class="topbar"><a class="brand" :href="homeUrl" aria-label="Caelum Ledger 首页"><span class="brand-mark">C</span><span>CAELUM <small>LEDGER</small></span></a><span class="privacy-note">本地存储 · 私密账本</span></header>
    <main class="page"><RouterView /></main>
    <nav v-if="!isRecord" class="tabbar" aria-label="主导航">
      <RouterLink to="/" :class="{ selected: active === '/' }"><span class="nav-icon">⌂</span><span>账本</span></RouterLink>
      <RouterLink to="/statistics" :class="{ selected: active === '/statistics' }"><span class="nav-icon">◔</span><span>统计</span></RouterLink>
      <RouterLink to="/settings" :class="{ selected: active === '/settings' }"><span class="nav-icon">⚙</span><span>设置</span></RouterLink>
      <RouterLink v-if="showAddTab" to="/record" class="add-tab" aria-label="记一笔"><span>＋</span></RouterLink>
    </nav>
    <div v-if="needRefresh || updateError" class="update-banner" role="status" aria-live="polite">
      <span>{{ updateError || '新版本已准备就绪' }}</span>
      <button v-if="needRefresh" :disabled="updating" @click="applyUpdate">
        {{ updateError ? '重试' : updating ? '更新中…' : '立即更新' }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.app-shell.record-mode { padding-top: env(safe-area-inset-top); padding-bottom: 0; }
.record-mode .page {
  height: calc(100vh - env(safe-area-inset-top));
  height: calc(100dvh - env(safe-area-inset-top));
  padding: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.record-mode .update-banner {
  top: calc(env(safe-area-inset-top) + 10px);
  bottom: auto;
}
</style>
