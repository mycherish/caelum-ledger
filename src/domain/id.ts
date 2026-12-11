const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const RANDOM_SOURCE_ERROR = '无法生成账单 ID：当前环境缺少可靠的随机数源'

function formatUuidV4(bytes: Uint8Array): string {
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function createId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined

  if (typeof cryptoApi?.randomUUID === 'function') {
    try {
      const id = cryptoApi.randomUUID()
      if (UUID_V4_PATTERN.test(id)) return id.toLowerCase()
    } catch {
      // randomUUID 在某些浏览器/非安全上下文中可能不存在或抛错，继续走 getRandomValues。
    }
  }

  if (typeof cryptoApi?.getRandomValues !== 'function') throw new Error(RANDOM_SOURCE_ERROR)

  let bytes: Uint8Array
  try {
    bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  } catch {
    throw new Error(RANDOM_SOURCE_ERROR)
  }
  return formatUuidV4(bytes)
}
