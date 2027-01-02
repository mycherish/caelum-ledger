<script setup lang="ts">
import { onUnmounted, ref, type ComponentPublicInstance } from 'vue'
import { providePaneSession } from '../composables/useLedgerSession'

const scroll = ref<HTMLElement | null>(null)
providePaneSession(scroll)

// 子视图在 beforeUnmount 保存可见行，须保留容器到子视图卸载完毕。
function bindScroll(node: Element | ComponentPublicInstance | null) {
  if (node instanceof HTMLElement) scroll.value = node
}
onUnmounted(() => { scroll.value = null })
</script>

<template>
  <main :ref="bindScroll" class="cl-scroll"><slot /></main>
</template>
