<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { onBeforeRouteLeave, useRoute } from 'vue-router'
import RecordSheet from '../components/RecordSheet.vue'
import { RECORD_GESTURE_CONTEXT } from '../composables/useRecordGesture'

/**
 * /record 的路由壳（很薄）：从 URL 取 ?id= 判断新建/编辑，渲染记账 Modal。
 * 业务状态全部在 RecordSheet 里；这里只负责把浏览器返回/路由离开接到「放弃确认」。
 */
const route = useRoute()
const editingId = computed(() => String(route.query.id ?? ''))
const sheetRef = ref<InstanceType<typeof RecordSheet> | null>(null)
const gesture = inject(RECORD_GESTURE_CONTEXT, null)
const gestureActive = computed(() => Boolean(gesture?.active.value))

onBeforeRouteLeave(() => {
  /* App 常驻的手势板接管时，路由守卫仍由本路由组件承担，委托给该板检查草稿。 */
  if (gesture?.active.value) return gesture.sheet.value?.canLeaveRoute() ?? true
  return sheetRef.value ? sheetRef.value.canLeaveRoute() : true
})
</script>

<template>
  <RecordSheet v-if="!gestureActive" ref="sheetRef" :editing-id="editingId" :refund-id="String(route.query.refundId ?? '')" />
</template>
