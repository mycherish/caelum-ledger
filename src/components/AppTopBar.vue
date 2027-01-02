<script setup lang="ts">
import { inject, type Ref } from 'vue'
import { Settings, ChevronLeft } from '@lucide/vue'
import { RouterLink } from 'vue-router'
import BirthdayGiftEntry from './birthday/BirthdayGiftEntry.vue'

defineProps<{ ledger?: boolean; sectionTitle?: string; settings?: boolean; back?: boolean }>()
const birthdayGiftVisible = inject<Ref<boolean> | null>('birthdayGiftVisible', null)
const birthdayArchiveVisible = inject<Ref<boolean> | null>('birthdayArchiveVisible', null)
const openBirthdayGift = inject<(() => void) | null>('openBirthdayGift', null)
const emit = defineEmits<{
  /** 品牌胶囊被点击（壳据此在首页滚动到顶部） */
  brand: []
  back: []
}>()
</script>

<template>
  <header class="cl-topbar" :class="{ 'home-bar': ledger || sectionTitle }" aria-label="账本顶部导航">
    <button v-if="back" type="button" class="top-action" aria-label="返回上一页" @click="emit('back')">
      <ChevronLeft :size="21" aria-hidden="true" />
    </button>
    <h1 v-if="ledger"><button type="button" @click="emit('brand')">云岫账本</button></h1>
    <span v-else-if="sectionTitle" class="section-title" aria-hidden="true">{{ sectionTitle }}</span>
    <RouterLink
      v-else
      class="cl-brand-pill"
      to="/"
      aria-label="Caelum Ledger 云岫账本首页"
      @click="emit('brand')"
    >
      <span class="cl-brand-mark" aria-hidden="true">C</span>
      <span class="cl-brand-copy" aria-hidden="true">
        <span class="cl-brand-word">CAELUM</span>
        <span class="cl-brand-sub">云岫账本</span>
      </span>
    </RouterLink>

    <slot name="month" />
    <BirthdayGiftEntry
      v-if="ledger && birthdayGiftVisible"
      :archived="birthdayArchiveVisible ?? false"
      @open="openBirthdayGift?.()"
    />
    <RouterLink v-if="settings" class="top-action" to="/settings" aria-label="设置">
      <Settings :size="21" aria-hidden="true" />
    </RouterLink>
  </header>
</template>

<style scoped>
.cl-topbar {
  position: fixed;
  z-index: var(--cl-z-nav);
  top: var(--cl-topbar-inset);
  left: 0;
  right: 0;
  margin-inline: auto;
  max-width: var(--cl-page-max);
  height: var(--cl-nav-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cl-space-2);
  padding-inline: max(var(--cl-page-gutter), var(--cl-safe-left))
    max(var(--cl-page-gutter), var(--cl-safe-right));
  pointer-events: none;
}

.cl-brand-pill {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: var(--cl-hit-min);
  height: var(--cl-nav-height);
  padding: 0 var(--cl-space-3) 0 5px;
  border: 1px solid var(--cl-surface-outline);
  border-radius: var(--cl-radius-pill);
  background: linear-gradient(180deg, var(--cl-surface) 0%, var(--cl-surface-2) 100%);
  box-shadow: var(--cl-shadow-control);
  pointer-events: auto;
  transition:
    box-shadow var(--cl-dur-press) var(--cl-ease-press),
    transform var(--cl-dur-press) var(--cl-ease-press);
}

.cl-brand-pill:active {
  box-shadow: var(--cl-shadow-pressed);
  transform: scale(var(--cl-press-scale));
}

.cl-brand-pill:focus-visible {
  outline-offset: 2px;
}

.cl-brand-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border: 1px solid var(--cl-hero-border);
  border-radius: 12px;
  background: var(--cl-hero-surface);
  box-shadow: var(--cl-shadow-control);
  color: var(--cl-text-on-material);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 19px;
  line-height: 1;
}

.cl-brand-copy {
  display: grid;
  gap: 1px;
  line-height: 1;
}

.cl-brand-word {
  font-size: var(--cl-fs-footnote);
  line-height: 1;
  letter-spacing: 0.13em;
  font-weight: var(--cl-weight-bold);
  color: var(--cl-text-1);
}

.cl-brand-sub {
  font-size: var(--cl-fs-caption-2);
  line-height: var(--cl-lh-caption-2);
  letter-spacing: 0.08em;
  color: var(--cl-text-3);
}

/* 窄屏（≤359）或大字号时先让出字标，保留标记与无障碍名称。 */
@media (max-width: 359px) {
  .cl-brand-pill {
    padding-inline: 5px;
  }
  .cl-brand-copy {
    display: none;
  }
}
.home-bar {
  background: var(--cl-bg);
  gap: 0;
  pointer-events: auto;
}
.home-bar::before {
  content: '';
  position: absolute;
  bottom: 100%;
  inset-inline: 0;
  height: var(--cl-topbar-inset);
  background: var(--cl-bg);
}
.home-bar h1 {
  flex: 1;
  white-space: nowrap;
  font-size: clamp(19px, 6.2vw, 25px);
  letter-spacing: -0.04em;
}
.home-bar h1 button {
  min-height: var(--cl-hit-min);
  font: inherit;
}
.home-bar :deep(.cl-month-pill) {
  background: none;
  border: none;
  box-shadow: none;
}
.home-bar :deep(.cl-bday-entry) {
  color: var(--cl-accent);
  width: var(--cl-hit-min);
  padding: 0;
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
  border: none;
}
.home-bar :deep(.cl-bday-entry > span) {
  display: none;
}
@media (max-width: 359px) {
  .home-bar {
    padding-inline: var(--cl-space-2);
  }
  .home-bar :deep(.cl-month-label) {
    font-size: var(--cl-fs-footnote);
  }
}
.section-title { font-size: clamp(19px, 6vw, 25px); font-weight: var(--cl-weight-bold); white-space: nowrap; }
.top-action {
  display: grid;
  place-items: center;
  flex: 0 0 var(--cl-hit-min);
  height: var(--cl-hit-min);
  border-radius: 50%;
  color: var(--cl-text-1);
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-1);
  pointer-events: auto;
}
.section-title { flex: 1; }
.top-action + .section-title { margin-left: 12px; }
.home-bar :deep(.cl-bday-entry) { margin-right: 4px; }
@media (max-width: 420px) {
  .home-bar:has(.cl-bday-entry) { padding-inline: 10px; }
  .home-bar:has(.cl-bday-entry) h1 { font-size: 20px; }
}
@media (max-width: 365px) {
  .home-bar .section-title, .home-bar h1 { font-size: 18px; }
  .home-bar:has(.cl-bday-entry) h1 { font-size: 16px; }
  .home-bar:has(.cl-bday-entry) :deep(.cl-month-label span:first-child) { font-size: 0; }
  .home-bar:has(.cl-bday-entry) :deep(.cl-month-label)::before { content: attr(data-short); font-size: 13px; }
}
</style>
