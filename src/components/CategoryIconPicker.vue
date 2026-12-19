<script setup lang="ts">
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import { categoryIconGroups, resolveCategoryIcon } from '../domain/category-icons'
import CategoryIcon from './CategoryIcon.vue'

const icon = defineModel<string>({ required: true })
const selected = computed(() => resolveCategoryIcon(icon.value)?.id)
</script>

<template>
  <div class="picker">
    <div v-for="group in categoryIconGroups" :key="group.name" role="group" :aria-label="group.name">
      <h3>{{ group.name }}</h3>
      <div class="choices">
        <button
          v-for="option in group.icons"
          :key="option.id"
          type="button"
          :aria-label="`选择图标「${option.label}」`"
          :aria-pressed="selected === option.id"
          @click="icon = option.id"
        >
          <CategoryIcon class="choice-icon" :icon="option.id" />
          <span>{{ option.label }}</span>
          <Check v-if="selected === option.id" class="check" aria-hidden="true" :size="14" :stroke-width="3" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.picker {
  display: grid;
  gap: var(--cl-space-5);
}
h3 {
  margin-block-end: var(--cl-space-2);
  color: var(--cl-text-3);
  font-size: var(--cl-fs-footnote);
  font-weight: var(--cl-weight-medium);
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(var(--cl-hit-min), 1fr));
  gap: var(--cl-space-2);
}
button {
  position: relative;
  display: grid;
  place-items: center;
  padding-block: var(--cl-space-1) var(--cl-space-2);
  min-block-size: var(--cl-hit-min);
  border-radius: var(--cl-radius-sm);
  border: var(--cl-hairline) solid var(--cl-line);
  color: var(--cl-text-2);
  background: var(--cl-surface);
  font-size: var(--cl-fs-caption);
  line-height: var(--cl-lh-caption);
}
.choice-icon {
  background: transparent;
}
button:active {
  background: var(--cl-accent-soft);
}
button[aria-pressed='true'] {
  color: var(--cl-accent);
  background: var(--cl-tab-active-bg);
  border-color: var(--cl-accent);
  font-weight: var(--cl-weight-semibold);
}
.check {
  position: absolute;
  top: 0;
  right: 0;
  padding: 1px;
  color: var(--cl-on-accent);
  background: var(--cl-accent-fill);
  border-radius: var(--cl-radius-pill);
}
</style>
