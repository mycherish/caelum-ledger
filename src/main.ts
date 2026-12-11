import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import LedgerView from './views/LedgerView.vue'
import RecordView from './views/RecordView.vue'
import StatisticsView from './views/StatisticsView.vue'
import SettingsView from './views/SettingsView.vue'
import { initializeDatabase } from './repositories/db'
import { decodeGitHubPagesRedirect } from './router/github-pages'
import './styles/base.css'

const redirect = decodeGitHubPagesRedirect(window.location)
if (redirect) window.history.replaceState(null, '', redirect)

const router = createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes: [
  { path: '/', component: LedgerView }, { path: '/record', component: RecordView },
  { path: '/statistics', component: StatisticsView }, { path: '/settings', component: SettingsView }
] })
initializeDatabase().then(() => createApp(App).use(router).mount('#app')).catch(error => {
  console.error(error)
  document.querySelector('#app')!.textContent = '账本初始化失败，请刷新页面重试。'
})
