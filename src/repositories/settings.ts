import type { AppSettings } from '../domain/types'
import { LOAN_FEATURE_KEY } from '../domain/loan'
import { db } from './db'
import { publishLedgerSync } from '../services/ledger-sync'

export const settingsRepository = {
  async get<T>(key: string, fallback: T): Promise<T> {
    const row = await db.settings.get(key)
    return row ? (row.value as T) : fallback
  },
  async set(key: string, value: unknown) {
    const row: AppSettings = { key, value, updatedAt: Date.now() }
    await db.settings.put(row)
    publishLedgerSync('mutation')
    return row
  },
  async getLoanManagementEnabled() {
    try {
      return Boolean(await this.get(LOAN_FEATURE_KEY, false))
    } catch {
      return false
    }
  },
  async setLoanManagementEnabled(enabled: boolean) {
    return this.set(LOAN_FEATURE_KEY, enabled)
  },
}
