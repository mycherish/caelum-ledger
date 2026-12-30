import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import LedgerView from './views/LedgerView.vue'
import RecordView from './views/RecordView.vue'
import StatisticsView from './views/StatisticsView.vue'
import SettingsView from './views/SettingsView.vue'
import ImportView from './views/ImportView.vue'
import LoansView from './views/LoansView.vue'
import { initializeDatabase, STALE_DATABASE_MESSAGE } from './repositories/db'
import { decodeGitHubPagesRedirect } from './router/github-pages'
import './styles/base.css'
import './styles/themes.css'
import { initializeAppearance } from './composables/useAppearance'

initializeAppearance()

const redirect = decodeGitHubPagesRedirect(window.location)
if (redirect) window.history.replaceState(null, '', redirect)

const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes: [
  {
    path: '/',
    component: LedgerView,
    // 记账是浮在账本之上的 Modal：作为子路由渲染，账本页常驻、不丢滚动位置。
    // URL 仍是 /record（保持深链与 404.html 还原逻辑不变），meta.overlay 供壳判断。
    children: [{ path: 'record', component: RecordView, meta: { overlay: true } }],
  },
  { path: '/statistics', component: StatisticsView },
  { path: '/settings', component: SettingsView },
  { path: '/import', component: ImportView },
  { path: '/loans', component: LoansView }
] })

initializeDatabase()
  .then(() => createApp(App).use(router).mount('#app'))
  .catch((error) => {
    console.error(error)
    document.querySelector('#app')!.textContent =
      error?.message === STALE_DATABASE_MESSAGE ? STALE_DATABASE_MESSAGE : '账本初始化失败，请刷新页面重试。'
  })
