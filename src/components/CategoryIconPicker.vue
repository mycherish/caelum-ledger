<script setup lang="ts">
import { categoryIconGroups } from '../domain/category-icons'

const icon = defineModel<string>({ required: true })
</script>

<template>
  <div class="picker">
    <div v-for="group in categoryIconGroups" :key="group.name" role="group" :aria-label="group.name">
      <h3>{{ group.name }}</h3>
      <div class="choices">
        <button
          v-for="value in group.icons"
          :key="value"
          type="button"
          :aria-label="`选择图标「${value}」`"
          :aria-pressed="icon === value"
          @click="icon = value"
        >
          {{ value }}
          <svg v-if="icon === value" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12">
            <path
              d="m2 6 3 3 5-6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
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
  min-block-size: var(--cl-hit-min);
  border-radius: var(--cl-radius-sm);
  border: var(--cl-hairline) solid var(--cl-line);
  color: var(--cl-text-2);
  background: var(--cl-surface);
  font-size: var(--cl-fs-body);
}
button:active {
  background: var(--cl-accent-soft);
}
button[aria-pressed='true'] {
  color: var(--cl-on-accent);
  background: var(--cl-accent-fill);
  font-weight: var(--cl-weight-semibold);
}
svg {
  position: absolute;
  bottom: var(--cl-space-1);
  right: var(--cl-space-1);
}
</style>
