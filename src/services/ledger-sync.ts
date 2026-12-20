export type LedgerSyncKind = 'mutation' | 'restore' | 'update-request' | 'update-blocked'

export interface LedgerSyncEvent {
  kind: LedgerSyncKind
  id: string
  source: string
  requestId?: string
}

export interface DraftGuard {
  isDirty: () => boolean
  onExternalChange?: (event: LedgerSyncEvent) => void
}

const CHANNEL_NAME = 'caelum-ledger-sync-v1'
const STORAGE_KEY = 'caelum-ledger-sync-event-v1'
const source = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
const listeners = new Set<(event: LedgerSyncEvent) => void>()
const guards = new Set<DraftGuard>()
const seenEventIds = new Set<string>()
let channel: BroadcastChannel | undefined
let initialized = false

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function deliver(event: LedgerSyncEvent) {
  if (seenEventIds.has(event.id)) return
  seenEventIds.add(event.id)
  if (seenEventIds.size > 256) seenEventIds.delete(seenEventIds.values().next().value as string)
  listeners.forEach((listener) => listener(event))
  if (event.kind === 'restore' || event.kind === 'update-request') {
    guards.forEach((guard) => {
      if (guard.isDirty()) guard.onExternalChange?.(event)
    })
  }
  if (event.kind === 'update-request' && [...guards].some((guard) => guard.isDirty())) {
    publishLedgerSync('update-blocked', event.requestId)
  }
}

function initialize() {
  if (initialized || !isBrowser()) return
  initialized = true
  if ('BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME)
      channel.addEventListener('message', (message) => {
        const event = message.data as Partial<LedgerSyncEvent>
        if (event?.source !== source && typeof event?.kind === 'string' && typeof event?.id === 'string') {
          deliver(event as LedgerSyncEvent)
        }
      })
    } catch {
      channel = undefined
    }
  }
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return
    try {
      const incoming = JSON.parse(event.newValue) as Partial<LedgerSyncEvent>
      if (incoming.source !== source && typeof incoming.kind === 'string' && typeof incoming.id === 'string') {
        deliver(incoming as LedgerSyncEvent)
      }
    } catch {
      /* an unrelated storage value is ignored */
    }
  })
}

export function publishLedgerSync(kind: LedgerSyncKind, requestId?: string): LedgerSyncEvent {
  initialize()
  const event: LedgerSyncEvent = {
    kind,
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    source,
    requestId,
  }
  try {
    channel?.postMessage(event)
  } catch {
    /* storage fallback below */
  }
  if (isBrowser()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(event))
    } catch {
      /* storage may be disabled */
    }
  }
  return event
}

export function subscribeLedgerSync(listener: (event: LedgerSyncEvent) => void): () => void {
  initialize()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function registerDraftGuard(guard: DraftGuard): () => void {
  initialize()
  guards.add(guard)
  return () => guards.delete(guard)
}

export function hasDirtyDrafts(): boolean {
  return [...guards].some((guard) => guard.isDirty())
}

export async function requestApplicationUpdate(timeoutMs = 350): Promise<boolean> {
  if (hasDirtyDrafts()) return false
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  let blocked = false
  const stop = subscribeLedgerSync((event) => {
    if (event.kind === 'update-blocked' && event.requestId === requestId) blocked = true
  })
  publishLedgerSync('update-request', requestId)
  await new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs))
  stop()
  return !blocked && !hasDirtyDrafts()
}

export function closeLedgerSync() {
  channel?.close()
  channel = undefined
  listeners.clear()
  guards.clear()
  seenEventIds.clear()
  initialized = false
}
