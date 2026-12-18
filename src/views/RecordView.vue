<script setup lang="ts">
import { computed, ref } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'
import RecordSheet from '../components/RecordSheet.vue'

/**
 * /record 的路由壳（很薄）：从 URL 取 ?id= 判断新建/编辑，渲染记账 Modal。
 * 业务状态全部在 RecordSheet 里；这里只负责把浏览器返回/路由离开接到「放弃确认」。
 */
const route = useRoute()
const editingId = computed(() => String(route.query.id ?? ''))
const sheetRef = ref<InstanceType<typeof RecordSheet> | null>(null)

onBeforeRouteLeave(() => (sheetRef.value ? sheetRef.value.canLeaveRoute() : true))
</script>

<template>
  <RecordSheet ref="sheetRef" :editing-id="editingId" :refund-id="String(route.query.refundId ?? '')" />
</template>
