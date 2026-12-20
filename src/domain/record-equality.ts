/**
 * Compare two records without relying on object identity. IndexedDB returns a
 * fresh structured clone on every read, so an edit form needs a deterministic
 * value comparison before it can safely write its draft back.
 */
export class EditConflictError extends Error {
  constructor(message = '记录已变更，请重新打开后再保存') {
    super(message)
    this.name = 'EditConflictError'
  }
}

class UncomparableRecordError extends Error {}

function encode(value: unknown, stack: Set<object>): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  if (typeof value === 'string') return `string:${JSON.stringify(value)}`
  if (typeof value === 'boolean') return `boolean:${value ? '1' : '0'}`
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return 'number:NaN'
    if (value === Infinity) return 'number:+Infinity'
    if (value === -Infinity) return 'number:-Infinity'
    return `number:${Object.is(value, -0) ? '-0' : String(value)}`
  }
  if (typeof value === 'bigint') return `bigint:${value.toString()}`
  if (typeof value === 'symbol' || typeof value === 'function') throw new UncomparableRecordError()
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new UncomparableRecordError()
    return `date:${value.getTime()}`
  }
  if (value instanceof ArrayBuffer) {
    return `buffer:${Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    return `view:${value.constructor.name}:${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
  }
  if (value instanceof RegExp || (typeof Blob !== 'undefined' && value instanceof Blob)) {
    throw new UncomparableRecordError()
  }
  if (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) {
    throw new UncomparableRecordError()
  }
  if (stack.has(value)) throw new UncomparableRecordError()
  stack.add(value)
  try {
    if (Array.isArray(value)) {
      return `array:[${value.map((item) => encode(item, stack)).join(',')}]`
    }
    if (value instanceof Map) {
      return `map:[${Array.from(value, ([key, item]) => `${encode(key, stack)}=>${encode(item, stack)}`).join(',')}]`
    }
    if (value instanceof Set) {
      return `set:[${Array.from(value, (item) => encode(item, stack)).join(',')}]`
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) throw new UncomparableRecordError()
    const object = value as Record<string, unknown>
    const keys = Object.keys(object).sort()
    return `object:{${keys.map((key) => `${JSON.stringify(key)}:${encode(object[key], stack)}`).join(',')}}`
  } finally {
    stack.delete(value)
  }
}

export function recordsEqual(left: unknown, right: unknown): boolean {
  try {
    return encode(left, new Set()) === encode(right, new Set())
  } catch (error) {
    if (error instanceof UncomparableRecordError) throw error
    throw new UncomparableRecordError()
  }
}

export function assertRecordUnchanged(current: unknown, expected: unknown, label: string): void {
  try {
    if (current === undefined || !recordsEqual(current, expected)) {
      throw new EditConflictError(`${label}已变更，请重新打开后再保存`)
    }
  } catch (error) {
    if (error instanceof EditConflictError) throw error
    throw new EditConflictError(`${label}无法可靠核对，请重新打开后再保存`)
  }
}
