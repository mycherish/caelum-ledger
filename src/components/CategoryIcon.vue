<script setup lang="ts">
import { displayCategoryIcon } from '../domain/category-icons'

defineProps<{ icon?: string }>()
</script>

<template>
  <span class="category-glyph" aria-hidden="true" :title="icon">{{ displayCategoryIcon(icon) }}</span>
</template>

<style scoped>
.category-glyph {
  display: inline-grid;
  flex: none;
  place-items: center;
  overflow: hidden;
  white-space: nowrap;
  inline-size: var(--cl-row-icon);
  block-size: var(--cl-row-icon);
  border-radius: var(--cl-radius-row-icon);
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
  font-size: var(--cl-fs-subhead);
  line-height: 1;
}
</style>
