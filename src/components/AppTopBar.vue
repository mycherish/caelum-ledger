<script setup lang="ts">
import { RouterLink } from 'vue-router'

/**
 * 悬浮顶栏：左上品牌胶囊 + 右侧页面需要的月份胶囊（由壳通过 #month 插槽传入）。
 * Soft Sculpted 3.0：顶栏不再使用 Liquid Glass，改为瓷白柔拟物控件；
 * 固定定位、不占文档流、容器不吃事件，只有两枚控件接事件。
 */
const emit = defineEmits<{
  /** 品牌胶囊被点击（壳据此在首页滚动到顶部） */
  brand: []
}>()
</script>

<template>
  <header class="cl-topbar" aria-label="账本顶部导航">
    <RouterLink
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
  padding-inline: max(var(--cl-page-gutter), var(--cl-safe-left)) max(var(--cl-page-gutter), var(--cl-safe-right));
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
  .cl-brand-pill { padding-inline: 5px; }
  .cl-brand-copy { display: none; }
}
</style>
