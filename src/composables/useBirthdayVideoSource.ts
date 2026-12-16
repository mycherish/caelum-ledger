import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import type { BirthdayVideoRecord } from '../domain/birthday-video'

export type BirthdayVideoSourceStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'error'

export interface BirthdayVideoSourceDependencies {
  getVideo: () => Promise<Pick<BirthdayVideoRecord, 'blob'> | null | undefined>
  createObjectURL: (blob: Blob) => string
  revokeObjectURL: (url: string) => void
}

export interface BirthdayVideoSourceApi {
  status: Ref<BirthdayVideoSourceStatus>
  url: Ref<string>
  reload: () => Promise<void>
}

/**
 * 每次生日体验打开时，从 IndexedDB 重新读取本地视频并创建一个新的 Object URL；
 * 关闭/卸载时立即 revoke。Object URL 是本地 Blob 的短期句柄，不会进入网络或缓存。
 */
export function useBirthdayVideoSource(active: Ref<boolean>, dependencies: BirthdayVideoSourceDependencies): BirthdayVideoSourceApi {
  const status = ref<BirthdayVideoSourceStatus>('idle')
  const url = ref('')
  let generation = 0
  let activeUrl: string | null = null

  function release(): void {
    if (activeUrl) {
      try { dependencies.revokeObjectURL(activeUrl) } catch { /* URL 已失效也视为已释放 */ }
      activeUrl = null
    }
    url.value = ''
  }

  async function reload(): Promise<void> {
    const token = ++generation
    release()
    status.value = 'loading'
    try {
      const record = await dependencies.getVideo()
      if (token !== generation) return
      if (!record || !(record.blob instanceof Blob)) {
        status.value = 'missing'
        return
      }
      const nextUrl = dependencies.createObjectURL(record.blob)
      if (token !== generation) {
        dependencies.revokeObjectURL(nextUrl)
        return
      }
      activeUrl = nextUrl
      url.value = nextUrl
      status.value = 'ready'
    } catch (error) {
      if (token !== generation) return
      console.error('Failed to read birthday video from IndexedDB:', error)
      release()
      status.value = 'error'
    }
  }

  watch(
    active,
    (isActive) => {
      if (isActive) {
        void reload()
      } else {
        generation += 1
        release()
        status.value = 'idle'
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    generation += 1
    release()
  })

  return { status, url, reload }
}
