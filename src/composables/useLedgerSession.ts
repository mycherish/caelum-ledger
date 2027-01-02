import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowReactive, watch, type InjectionKey, type Ref } from 'vue'
import { isValidLocalDate, localDate } from '../domain/date'

interface Position {
  top: number
  id?: string
  date?: string
  offset?: number
}

function newMonth() {
  return {
    selectedDate: '', anchor: '', query: '', searchOpen: false, categoryFilter: '',
    projectQuery: '', scope: 'month' as 'month' | 'all', projectLimit: 5,
    trendIncome: false, showCategories: false,
  }
}

export function createLedgerSession(scroll = ref<HTMLElement | null>(null)) {
  const months = shallowReactive(new Map<string, ReturnType<typeof newMonth>>())
  const positions = new Map<string, Position>()
  const hidden = ref(false)
  const loanFilter = ref<'open' | 'settled' | 'all'>('open')
  const version = ref(0)
  const expanded = ref(false)
  const origins = new Map<string, string>()
  const savedRow = ref('')
  const settingsFrom = ref('/')
  const recordFrom = ref('/')
  function state(key: string) {
    let value = months.get(key)
    if (!value) {
      value = shallowReactive(newMonth())
      months.set(key, value)
    }
    return value
  }
  function reset() {
    for (const value of months.values()) Object.assign(value, newMonth())
    version.value++
    loanFilter.value = 'open'
    positions.clear()
    origins.clear()
    expanded.value = false
    savedRow.value = ''
  }
  return {
    state, scroll, positions, expanded, origins, hidden, savedRow, settingsFrom, recordFrom,
    loanFilter, version, reset,
  }
}

type Session = ReturnType<typeof createLedgerSession>
const key: InjectionKey<Session> = Symbol('ledger-session')

export function provideLedgerSession(scroll: Ref<HTMLElement | null>) {
  const session = createLedgerSession(scroll)
  provide(key, session)
  return session
}

export function useLedgerSession() {
  return inject(key, null) ?? provideLedgerSession(ref(null))
}

export function providePaneSession(scroll: Ref<HTMLElement | null>) {
  provide(key, { ...useLedgerSession(), scroll })
}

export function newEntryDate(selected: string, today = localDate()) {
  return selected && isValidLocalDate(selected) && selected <= today ? selected : today
}

export function useMonthFields(session: Session, month: Ref<string>) {
  return <K extends keyof ReturnType<typeof newMonth>>(field: K) => computed({
    get: () => session.state(month.value)[field],
    set: value => { session.state(month.value)[field] = value },
  })
}

function capture(el: HTMLElement): Position {
  const top = el.scrollTop
  if (!top) return { top }
  const edge = el.getBoundingClientRect().top + (parseFloat(getComputedStyle(el).scrollPaddingTop) || 0)
  // 日期组按屏幕顺序平铺。长月账本只读取对数次布局信息。
  const rows = el.querySelectorAll<HTMLElement>('[data-row]')
  let left = 0
  let right = rows.length
  while (left < right) {
    const middle = Math.floor((left + right) / 2)
    if (rows[middle].getBoundingClientRect().top < edge) left = middle + 1
    else right = middle
  }
  const row = rows[left]
  return row ? { top, id: row.dataset.row, date: row.dataset.day, offset: row.getBoundingClientRect().top } : { top }
}

function restore(el: HTMLElement, position?: Position) {
  if (position?.id) {
    const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-row]'))
    const row = rows.find(item => item.dataset.row === position.id)
      ?? rows.find(item => item.dataset.day === position.date)
    if (row) {
      el.scrollTop += row.getBoundingClientRect().top - (position.offset ?? 0)
      return
    }
  }
  el.scrollTop = position?.top ?? 0
}

/** 离开前保存旧 DOM 的锚点。切月等待异步数据，同月筛选等待 Vue 完成渲染。 */
export function usePagePosition(
  session: Session,
  page: string,
  month: Ref<string>,
  filterKey: () => string = () => '',
) {
  let ready = false
  let mounted = true
  const current = computed(() => [session.version.value, month.value, filterKey()] as const)
  function positionKey(value: typeof current.value) {
    return JSON.stringify([page, ...value])
  }
  function remember(value: typeof current.value) {
    if (!ready || !session.scroll.value || session.version.value !== value[0]) return
    const id = positionKey(value)
    const cache = session.positions
    cache.delete(id)
    cache.set(id, capture(session.scroll.value))
    // 不让逐字搜索在内存里无限积累。
    if (cache.size > 40) cache.delete(cache.keys().next().value!)
  }
  async function resume(onlyKnown = false) {
    const value = current.value
    await nextTick()
    if (!mounted || value !== current.value || !session.scroll.value) return
    const position = session.positions.get(positionKey(value))
    if (position || !onlyKnown) restore(session.scroll.value, position)
  }
  watch(current, (value, previous) => {
    remember(previous)
    if (previous[1] !== value[1]) ready = false
    else if (ready) void resume(true)
  })
  onBeforeUnmount(() => {
    remember(current.value)
    mounted = false
  })
  return async () => {
    if (!mounted || ready) return
    ready = true
    await resume()
  }
}
