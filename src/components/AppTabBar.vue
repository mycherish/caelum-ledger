<script setup lang="ts">
import { RouterLink } from 'vue-router'

withDefaults(
  defineProps<{
    /** 空账本时隐藏 FAB，避免与空态主按钮形成两个等价主操作（05 §3.5） */
    showFab?: boolean
  }>(),
  { showFab: true },
)

const emit = defineEmits<{
  /** 「记一笔」被点击（壳负责跳转 / 打开 Sheet） */
  add: []
}>()
</script>

<template>
  <nav class="cl-tabbar cl-glass-nav" aria-label="主导航">
    <RouterLink class="cl-tab" active-class="cl-tab--active" to="/">
      <svg class="cl-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
        <path d="M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4" />
      </svg>
      <span class="cl-tab-label">账本</span>
    </RouterLink>

    <RouterLink class="cl-tab" active-class="cl-tab--active" to="/statistics">
      <svg class="cl-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4.5 19.5h15" />
        <path d="M8.5 16V11M12.5 16V6.5M16.5 16v-3" />
      </svg>
      <span class="cl-tab-label">统计</span>
    </RouterLink>

    <button v-if="showFab" class="cl-fab" type="button" aria-label="记一笔" @click="emit('add')">
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
        <path d="M12 5.5v13M5.5 12h13" />
      </svg>
    </button>

    <RouterLink class="cl-tab" active-class="cl-tab--active" to="/settings">
      <svg class="cl-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4.5 8.5h7.5M17.5 8.5h2M4.5 15.5h2M12 15.5h7.5" />
        <circle cx="14.5" cy="8.5" r="2.2" />
        <circle cx="9" cy="15.5" r="2.2" />
      </svg>
      <span class="cl-tab-label">设置</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.cl-tabbar {
  position: fixed;
  z-index: var(--cl-z-tabbar);
  left: var(--cl-tabbar-inset);
  right: var(--cl-tabbar-inset);
  bottom: calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom));
  margin-inline: auto;
  max-width: calc(var(--cl-page-max) - var(--cl-tabbar-inset) * 2);
  height: var(--cl-tabbar-height);
  display: flex;
  align-items: center;
  padding: 5px var(--cl-space-2);
  border-radius: var(--cl-radius-pill);
  overscroll-behavior: contain;
}

.cl-tab {
  position: relative;
  isolation: isolate;
  flex: 1 1 0;
  min-width: var(--cl-hit-min);
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border-radius: var(--cl-radius-pill);
  color: var(--cl-text-4);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-medium);
  -webkit-tap-highlight-color: transparent;
  transition:
    color var(--cl-dur-state) var(--cl-ease-standard),
    background-color var(--cl-dur-press) var(--cl-ease-press);
}

/* 选中态由 ::before 绘制，不增加 DOM；浅层冰川青 + 细描边 + 柔影。 */
.cl-tab::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: var(--cl-space-2) var(--cl-space-2);
  border-radius: var(--cl-radius-md);
  background: var(--cl-tab-active-bg);
  box-shadow: inset 0 0 0 1px var(--cl-tab-active-border), var(--cl-shadow-1);
  opacity: 0;
  transform: scale(.94);
  transition:
    opacity var(--cl-dur-state) var(--cl-ease-standard),
    transform var(--cl-dur-state) var(--cl-ease-standard);
}

.cl-tab--active::before {
  opacity: 1;
  transform: scale(1);
}

.cl-tab:active {
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
}

.cl-tab:focus-visible {
  outline-offset: -3px;
}

.cl-tab--active {
  color: var(--cl-accent);
  font-weight: var(--cl-weight-semibold);
}

.cl-tab-icon {
  width: var(--cl-space-6);
  height: var(--cl-space-6);
  transition: transform var(--cl-dur-state) var(--cl-ease-standard);
}

.cl-tab--active .cl-tab-icon {
  transform: translateY(-1px);
}

.cl-tab-label {
  white-space: nowrap;
}

/* 柔拟物 FAB：冰川青→午夜蓝实体，内沿高光 + 下沉反馈；不清空可读标签。 */
.cl-fab {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: var(--cl-fab-size);
  height: var(--cl-fab-size);
  margin-inline: var(--cl-space-1);
  border: 1px solid var(--cl-fab-ring);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-fab-surface);
  color: var(--cl-fab-ink);
  box-shadow: var(--cl-shadow-fab);
  -webkit-tap-highlight-color: transparent;
  transition:
    box-shadow var(--cl-dur-press) var(--cl-ease-press),
    transform var(--cl-dur-press) var(--cl-ease-press);
}

@media (prefers-reduced-motion: no-preference) {
  .cl-fab svg { transition: transform 150ms var(--cl-ease-press); }
  .cl-fab:active svg { transform: rotate(45deg) scale(.9); }
}
.cl-fab:active {
  background: var(--cl-accent-fill-pressed);
  box-shadow: var(--cl-shadow-pressed);
  transform: translateY(1px) scale(var(--cl-press-scale));
}

@media (max-width: 359px) {
  .cl-tabbar { padding-inline: 6px; }
  .cl-tab::before { inset-inline: 5px; }
  .cl-fab { margin-inline: 2px; }
}
/* 账本占左侧两格，统计和设置各占右侧一格，记账键保持在屏幕中线。 */
.cl-app--overview .cl-tabbar:has(.cl-fab),
.cl-app--ledger .cl-tabbar:has(.cl-fab) {
  display: grid;
  grid-template-columns: repeat(2, 1fr) auto repeat(2, 1fr);
  align-content: center;
}
.cl-app--overview .cl-tabbar:has(.cl-fab) .cl-tab:first-child,
.cl-app--ledger .cl-tabbar:has(.cl-fab) .cl-tab:first-child {
  grid-column: span 2;
  flex-direction: row;
  gap: var(--cl-space-2);
  margin-inline: var(--cl-space-1);
  font-size: var(--cl-fs-subhead);
}
.cl-app--overview .cl-fab,
.cl-app--ledger .cl-fab {
  grid-column: 3;
  grid-row: 1;
  margin-inline: var(--cl-space-2);
}
.cl-app--overview .cl-tab::before,
.cl-app--ledger .cl-tab::before {
  inset: 0;
  border-radius: var(--cl-radius-pill);
}
</style>
