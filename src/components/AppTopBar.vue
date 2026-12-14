<script setup lang="ts">
import { RouterLink } from 'vue-router'

/**
 * 悬浮顶栏：左上品牌胶囊 + 右侧「当前页面需要的顶部信息」（月份胶囊由页面/壳通过 #month 插槽传入）。
 * 固定定位、不占文档流、容器不吃事件（只有两枚胶囊接事件），因此不会挡住页面滚动。
 */
const emit = defineEmits<{
  /** 品牌胶囊被点击（壳据此在首页滚动到顶部） */
  brand: []
}>()
</script>

<template>
  <header class="cl-topbar" aria-label="账本顶部导航">
    <RouterLink
      class="cl-brand-pill cl-glass-float"
      to="/"
      aria-label="Caelum Ledger 首页"
      @click="emit('brand')"
    >
      <span class="cl-brand-mark" aria-hidden="true">C</span>
      <span class="cl-brand-word" aria-hidden="true">CAELUM</span>
    </RouterLink>

    <slot name="month" />
  </header>
</template>

<style scoped>
.cl-topbar {
  position: fixed;
  z-index: var(--cl-z-nav);
  /* 上沿 = max(安全区, 4px)：浏览器模式留最小呼吸，独立模式贴安全区，不侵入灵动岛 */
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
  gap: var(--cl-space-2);
  height: var(--cl-nav-height);
  padding: 0 var(--cl-space-3) 0 var(--cl-space-2);
  border-radius: var(--cl-radius-pill);
  pointer-events: auto;
}

.cl-brand-mark {
  display: grid;
  place-items: center;
  width: var(--cl-space-6);
  height: var(--cl-space-6);
  border-radius: var(--cl-radius-xs);
  background: var(--cl-accent-fill);
  color: var(--cl-on-accent);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: var(--cl-fs-subhead);
  line-height: 1;
}

.cl-brand-word {
  font-size: var(--cl-fs-caption-2);
  line-height: var(--cl-lh-caption-2);
  letter-spacing: var(--cl-ls-caption-2);
  font-weight: var(--cl-weight-bold);
  text-transform: uppercase;
  color: var(--cl-text-1);
}

/* 窄屏（≤389）或大字号时先让出字标，保留标记与无障碍名称 */
@media (max-width: 359px) {
  .cl-brand-word { display: none; }
}
</style>
