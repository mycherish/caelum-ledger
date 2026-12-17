/** Project names are an optional, single-valued ledger dimension. */
export const PROJECT_MAX_LENGTH = 60

export function normalizeProjectName(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function projectMatchKey(value: string): string {
  return normalizeProjectName(value).toLowerCase()
}

/** Returns the existing spelling for a project when one already exists (case-insensitive). */
export function canonicalProjectName(value: string, existing: readonly string[]): string {
  const normalized = normalizeProjectName(value)
  if (!normalized) return ''
  const matched = existing.find((name) => projectMatchKey(name) === projectMatchKey(normalized))
  return matched ?? normalized
}

export function distinctProjectNames(values: Iterable<string | undefined>): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    const normalized = normalizeProjectName(value ?? '')
    if (!normalized) continue
    const key = projectMatchKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(normalized)
  }
  return result.sort((a, b) => a.localeCompare(b, 'zh-CN'))
}
