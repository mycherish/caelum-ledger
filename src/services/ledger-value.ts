// 只编码从 IndexedDB 读出的结构化克隆。对象编号先于子节点分配，循环和共享引用均可还原。
type Atom = null | boolean | number | string | ['undefined'] | ['number' | 'bigint', string] | ['ref', number]
type Entry = [string, Atom]
type Node =
  | ['object', Entry[]]
  | ['array', number, Entry[]]
  | ['map', [Atom, Atom][]]
  | ['set', Atom[]]
  | ['date', Atom]
  | ['buffer', string]
  | ['view', string, Atom, number, number]

export interface ValueGraph {
  root: Atom
  nodes: Node[]
}

export class LedgerValueError extends Error {
  constructor(kind: string) {
    super(`无法无损处理账本数据（${kind}），操作已停止，原账本已保留`)
    this.name = 'LedgerValueError'
  }
}

function bufferBytes(buffer: ArrayBuffer): string {
  if ('resizable' in buffer && buffer.resizable) throw new LedgerValueError('可变长度 ArrayBuffer')
  const bytes = new Uint8Array(buffer)
  let result = ''
  // 分段长度是 3 的倍数，避免在中间插入 Base64 填充或向函数传入过多参数。
  for (let i = 0; i < bytes.length; i += 12288) {
    result += btoa(String.fromCharCode(...bytes.subarray(i, i + 12288)))
  }
  return result
}

export function encodeLedgerValue(input: unknown): ValueGraph {
  const seen = new Map<object, number>()
  const nodes: Node[] = []
  function visit(value: unknown): Atom {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
    if (typeof value === 'number') {
      if (Object.is(value, -0)) return ['number', '-0']
      return Number.isFinite(value) ? value : ['number', String(value)]
    }
    if (typeof value === 'undefined') return ['undefined']
    if (typeof value === 'bigint') return ['bigint', String(value)]
    if (typeof value !== 'object') throw new LedgerValueError(typeof value)
    const known = seen.get(value)
    if (known !== undefined) return ['ref', known]
    const id = seen.size
    seen.set(value, id)
    const kind = Object.prototype.toString.call(value).slice(8, -1)
    if (ArrayBuffer.isView(value)) {
      nodes[id] = ['view', kind, visit(value.buffer), value.byteOffset, value.byteLength]
    } else if (kind === 'ArrayBuffer') {
      nodes[id] = ['buffer', bufferBytes(value as ArrayBuffer)]
    } else if (kind === 'Date') {
      nodes[id] = ['date', visit(Date.prototype.getTime.call(value))]
    } else if (kind === 'Map') {
      nodes[id] = ['map', Array.from(value as Map<unknown, unknown>, ([key, item]) => [visit(key), visit(item)])]
    } else if (kind === 'Set') {
      nodes[id] = ['set', Array.from(value as Set<unknown>, visit)]
    } else if (kind === 'Object' || Array.isArray(value)) {
      const entries = Object.keys(value)
        .sort()
        .map((key): Entry => [key, visit((value as Record<string, unknown>)[key])])
      nodes[id] = Array.isArray(value) ? ['array', value.length, entries] : ['object', entries]
    } else {
      throw new LedgerValueError(kind)
    }
    return ['ref', id]
  }

  try {
    return { root: visit(input), nodes }
  } catch (error) {
    if (error instanceof LedgerValueError) throw error
    throw new LedgerValueError('记录结构过深或无法读取')
  }
}

// JSON 只能表达树。显式检查重复引用、空洞及非 JSON 值，不能用 stringify 后是否抛错来判断。
export function isJsonTree(input: unknown, optional: readonly string[] = []): boolean {
  const seen = new Set<object>()
  function check(value: unknown): boolean {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
    if (typeof value === 'number') return Number.isFinite(value) && !Object.is(value, -0)
    if (typeof value !== 'object' || seen.has(value)) return false
    seen.add(value)
    if (Array.isArray(value)) {
      const keys = Object.keys(value)
      return keys.length === value.length && keys.every((key, i) => key === String(i) && check(value[i]))
    }
    if (Object.prototype.toString.call(value) !== '[object Object]') return false
    for (const key of Object.keys(value)) {
      const item = (value as Record<string, unknown>)[key]
      if (value === input && item === undefined && optional.includes(key)) continue
      if (!check(item)) return false
    }
    return true
  }
  return check(input)
}
