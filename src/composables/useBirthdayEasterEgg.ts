import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import {
  hasBirthdayAutoShown,
  isBirthdayArchiveAvailable,
  isBirthdayDate,
  markBirthdayAutoShown,
  type BirthdayStorage,
} from '../domain/birthday'

export interface BirthdayEasterEggOptions {
  /** 可注入时钟，方便在测试里跨到生日当天。 */
  now?: () => Date
  /** undefined = 使用浏览器对应 storage；null = 该 storage 不可用。 */
  localStorage?: BirthdayStorage | null
  sessionStorage?: BirthdayStorage | null
  /** 是否已确认本地存在可读、大小一致的生日视频；抛错或未提供都按未就绪处理。 */
  hasReadyVideo?: () => Promise<boolean>
  /** 是否为允许自动展示的账本首页（设置、管理页、记账浮层等都应为 false）。 */
  isHome?: () => boolean
}

export interface BirthdayEasterEggApi {
  birthdayOpen: Ref<boolean>
  giftVisible: Ref<boolean>
  /** 生日次日起为 true：账本保留常驻入口，但不自动展示也不写当天标记。 */
  archiveVisible: Ref<boolean>
  /** 最近一次就绪检查的结果，与是否已展示分离。 */
  videoReady: Ref<boolean>
  openGift: () => void
  closeGift: () => void
  /** 重新读取时钟、路由、就绪度与标记；可重复调用，旧检查结果不会覆盖新状态。 */
  refresh: () => Promise<void>
  /** 仅抑制本次前台会话的自动展示；不写已展示标记，下次回到前台再评估。 */
  deferUntilNextOpen: () => void
}

function windowStorage(kind: 'localStorage' | 'sessionStorage'): BirthdayStorage | null {
  try {
    return window[kind] ?? null
  } catch {
    return null
  }
}

/**
 * 生日彩蛋按北京日期工作：当天第一次自动出示并留重看入口；次日起只保留常驻手动回看入口。
 * 不碰账本数据库；写入的只有生日当天 localStorage 的「已自动展示」标记，归档回看不写标记。
 * 自动展示必须先确认本地视频就绪，且只在真正打开封面的那一刻写标记。
 */
export function useBirthdayEasterEgg(options: BirthdayEasterEggOptions = {}): BirthdayEasterEggApi {
  const now = options.now ?? (() => new Date())
  const local = options.localStorage === undefined ? windowStorage('localStorage') : options.localStorage
  const session = options.sessionStorage === undefined ? windowStorage('sessionStorage') : options.sessionStorage
  const checkVideo = options.hasReadyVideo ?? (async () => false)
  const isHome = options.isHome ?? (() => true)

  const birthdayOpen = ref(false)
  const giftVisible = ref(false)
  const archiveVisible = ref(false)
  const videoReady = ref(false)
  let claimedThisPage = false
  let evaluationToken = 0
  let deferredUntilNextOpen = false

  function wasShown(): boolean {
    return claimedThisPage || hasBirthdayAutoShown(local) || hasBirthdayAutoShown(session)
  }

  function claim(): void {
    claimedThisPage = true
    // 先写主存储；失败时留给 sessionStorage 兜底。两个都写失败也不影响本次页面内只弹一次。
    if (!markBirthdayAutoShown(local)) markBirthdayAutoShown(session)
    markBirthdayAutoShown(session)
  }

  function pageIsVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden'
  }

  /** 同步入口状态；返回 true 表示仍是生日当天，继续评估当天首次自动展示。 */
  function syncDateMode(): boolean {
    const current = now()
    if (isBirthdayArchiveAvailable(current)) {
      videoReady.value = false
      archiveVisible.value = true
      giftVisible.value = true
      return false
    }
    archiveVisible.value = false
    if (!isBirthdayDate(current)) {
      videoReady.value = false
      giftVisible.value = false
      return false
    }
    return true
  }

  async function evaluate(): Promise<void> {
    const token = ++evaluationToken
    if (!syncDateMode()) return
    if (wasShown()) {
      giftVisible.value = true
      return
    }
    // 自动触发只发生在正常账本首页且页面可见时；这里不读视频、不写任何标记。
    if (!isHome() || !pageIsVisible()) {
      giftVisible.value = false
      return
    }

    let ready = false
    try {
      ready = (await checkVideo()) === true
    } catch {
      ready = false
    }
    // 异步期间可能路由切换/隐藏页面/重新评估；迟到的结果直接丢弃。
    if (token !== evaluationToken) return

    if (!syncDateMode()) return
    if (wasShown()) {
      giftVisible.value = true
      return
    }
    videoReady.value = ready
    if (!ready) {
      giftVisible.value = false
      return
    }
    // 写标记前把四个条件最终再校验一次；只有真正要展示的前一刻才 claim。
    if (deferredUntilNextOpen || !isHome() || !pageIsVisible()) {
      giftVisible.value = false
      return
    }
    claim()
    giftVisible.value = true
    birthdayOpen.value = true
  }

  // 初始异步判定；若条件未齐，不展示任何生日 UI，也不消耗当天机会。
  void evaluate()

  watch(isHome, (home) => {
    if (home) {
      void evaluate()
    } else {
      // 离开首页时让在途检查失效，迟到结果不能自动弹，也不能写标记。
      evaluationToken += 1
    }
  })

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') {
      // 下次重新回到前台视为「下次打开」；同时作废在途检查。
      deferredUntilNextOpen = false
      evaluationToken += 1
      return
    }
    if (document.visibilityState === 'visible') void evaluate()
  }

  onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange))
  onBeforeUnmount(() => {
    evaluationToken += 1
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  function openGift(): void {
    const current = now()
    if (isBirthdayArchiveAvailable(current)) {
      // 生日过后只提供手动回看；不写当天已展示标记，也不依赖视频是否就绪。
      archiveVisible.value = true
      giftVisible.value = true
      birthdayOpen.value = true
      return
    }
    if (!isBirthdayDate(current)) return
    archiveVisible.value = false
    // 手动打开也是在真正展示封面时才写标记，关闭后当天不再自动弹。
    claim()
    giftVisible.value = true
    birthdayOpen.value = true
  }

  function closeGift(): void {
    birthdayOpen.value = false
  }

  function deferUntilNextOpen(): void {
    deferredUntilNextOpen = true
  }

  return { birthdayOpen, giftVisible, archiveVisible, videoReady, openGift, closeGift, refresh: evaluate, deferUntilNextOpen }
}
