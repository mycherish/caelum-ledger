import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/caelum-ledger/'

export default defineConfig({
  base,
  plugins: [vue(), VitePWA({
    registerType: 'prompt',
    injectRegister: null,
    includeManifestIcons: false,
    manifest: {
      name: 'Caelum Ledger · 云岫账本', short_name: '云岫账本', description: '简单、私密、离线优先的个人记账工具',
      theme_color: '#26364F', background_color: '#26364F', display: 'standalone', display_override: ['fullscreen', 'standalone'],
      orientation: 'portrait', lang: 'zh-CN', start_url: base, scope: base,
      icons: [
        { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' }
      ]
    },
    workbox: { navigateFallback: 'index.html', globPatterns: ['**/*.{js,css,html,svg,png,jpg,jpeg,webp,ico,woff2}'], cleanupOutdatedCaches: true }
  })],
})
