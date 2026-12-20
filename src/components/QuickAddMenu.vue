<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { settingsRepository } from '../repositories/settings'

const emit = defineEmits<{ close: [] }>()
const enabled = ref(false)
onMounted(async () => {
  enabled.value = await settingsRepository.getLoanManagementEnabled()
})
</script>

<template>
  <div class="quick-add-backdrop" role="presentation" @click.self="emit('close')">
    <section class="quick-add-menu" role="dialog" aria-modal="true" aria-labelledby="quick-add-title">
      <h2 id="quick-add-title">记一笔</h2>
      <RouterLink class="quick-add-option" to="/record" @click="emit('close')">记一笔</RouterLink>
      <RouterLink
        v-if="enabled"
        class="quick-add-option quick-add-option--loan"
        to="/loans?new=1"
        @click="emit('close')"
        >借出一笔</RouterLink
      >
      <button class="quick-add-cancel" type="button" @click="emit('close')">取消</button>
    </section>
  </div>
</template>

<style scoped>
.quick-add-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: grid;
  place-items: end center;
  padding: 20px 16px calc(20px + env(safe-area-inset-bottom));
  background: rgb(0 0 0 / 28%);
}
.quick-add-menu {
  width: min(100%, 360px);
  padding: 18px;
  border-radius: 22px;
  background: var(--cl-surface);
  box-shadow: var(--cl-shadow-3);
}
.quick-add-menu h2 {
  margin: 0 0 12px;
  color: var(--cl-text-1);
  font-size: var(--cl-fs-title-3);
}
.quick-add-option,
.quick-add-cancel {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 48px;
  margin-top: 8px;
  border: 0;
  border-radius: 14px;
  background: var(--cl-fill-1);
  color: var(--cl-text-1);
  font: inherit;
  font-weight: var(--cl-weight-semibold);
  text-decoration: none;
}
.quick-add-option--loan {
  background: var(--cl-accent-soft);
  color: var(--cl-accent);
}
.quick-add-cancel {
  background: transparent;
  color: var(--cl-text-3);
}
</style>
