<script setup lang="ts">
/**
 * 3×4 数字键区（纯展示）。金额规则全部在 domain/money.ts 的 applyAmountKey 里，
 * 这里只把按键值抛给父组件，不自己拼接/校验金额。
 */
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ key: [key: string] }>()

const KEYS = [
  { value: '1', text: '1', label: '1' },
  { value: '2', text: '2', label: '2' },
  { value: '3', text: '3', label: '3' },
  { value: '4', text: '4', label: '4' },
  { value: '5', text: '5', label: '5' },
  { value: '6', text: '6', label: '6' },
  { value: '7', text: '7', label: '7' },
  { value: '8', text: '8', label: '8' },
  { value: '9', text: '9', label: '9' },
  { value: '.', text: '.', label: '小数点' },
  { value: '0', text: '0', label: '0' },
  { value: 'del', text: '⌫', label: '退格' },
]

function press(value: string) {
  if (props.disabled) return
  emit('key', value)
}
</script>

<template>
  <div class="cl-keypad" role="group" aria-label="金额键盘">
    <button
      v-for="key in KEYS"
      :key="key.value"
      type="button"
      class="cl-keypad-key"
      :aria-label="key.label"
      :disabled="disabled"
      @click="press(key.value)"
    >
      {{ key.text }}
    </button>
  </div>
</template>

<style scoped>
.cl-keypad {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--cl-space-2);
}

.cl-keypad-key {
  min-height: var(--cl-key-height);
  border: 1px solid var(--cl-line);
  border-radius: var(--cl-radius-md);
  background: var(--cl-surface);
  color: var(--cl-text-1);
  font-size: var(--cl-fs-title-2);
  line-height: 1;
  font-weight: var(--cl-weight-medium);
  font-variant-numeric: var(--cl-num-variant);
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: background-color var(--cl-dur-press) var(--cl-ease-press), transform var(--cl-dur-press) var(--cl-ease-press);
}

.cl-keypad-key:active {
  background: var(--cl-fill-1);
  color: var(--cl-accent);
  transform: scale(var(--cl-press-scale));
}

.cl-keypad-key:disabled {
  opacity: 0.5;
}
</style>
