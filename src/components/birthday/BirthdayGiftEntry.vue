<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ archived?: boolean }>(), { archived: false })
defineEmits<{ open: [] }>()

const label = computed(() => props.archived ? '生日贺卡' : '今天的礼物')
const ariaLabel = computed(() => props.archived ? '重看生日贺卡' : '重看今天的生日礼物')
</script>

<template>
  <button
    class="cl-bday-entry"
    type="button"
    :aria-label="ariaLabel"
    aria-haspopup="dialog"
    @click="$emit('open')"
  >
    <svg class="cl-bday-entry-icon" viewBox="0 0 24 24" width="18" height="18" fill="none"
      stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4.5 10.5h15v9.5h-15z" />
      <path d="M3.5 8h17v2.5h-17z" />
      <path d="M12 8v12" />
      <path d="M12 8C11.2 5.7 9.8 4.5 8.4 4.5 7.3 4.5 6.5 5.3 6.5 6.3 6.5 7.5 8 8 12 8Z" />
      <path d="M12 8c.8-2.3 2.2-3.5 3.6-3.5 1.1 0 1.9.8 1.9 1.8 0 1.2-1.5 1.7-5.5 1.7Z" />
    </svg>
    <span aria-hidden="true">{{ label }}</span>
  </button>
</template>

<style scoped>
.cl-bday-entry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  min-height: var(--cl-hit-min);
  padding: 0 var(--cl-space-3);
  border: 1px solid var(--cl-bday-gold-soft);
  border-radius: var(--cl-radius-pill);
  background: var(--cl-bday-paper);
  color: var(--cl-bday-clay);
  font-size: var(--cl-fs-footnote);
  line-height: var(--cl-lh-footnote);
  font-weight: var(--cl-weight-semibold);
  letter-spacing: .02em;
  white-space: nowrap;
  box-shadow: 0 8px 24px -18px var(--cl-bday-shadow);
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--cl-dur-press) var(--cl-ease-press), background-color var(--cl-dur-state) var(--cl-ease-standard);
}

.cl-bday-entry:active {
  transform: scale(var(--cl-press-scale));
  background: var(--cl-bday-paper-deep);
}

.cl-bday-entry:focus-visible {
  outline: 2px solid var(--cl-bday-clay);
  outline-offset: 3px;
}

.cl-bday-entry-icon {
  flex: none;
}

@media (max-width: 339px) {
  .cl-bday-entry > span { display: none; }
  .cl-bday-entry { width: var(--cl-hit-min); padding: 0; }
}
</style>
