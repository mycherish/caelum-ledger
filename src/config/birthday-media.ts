/**
 * 开发服务器可通过 .env.local 预览纪念卡照片。
 * 生产构建固定使用纪念卡占位图，避免将照片地址内联到公开前端。
 */
export interface BirthdayMedia {
  photoUrl: string
}

function readMediaUrl(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export const birthdayMedia: BirthdayMedia = {
  photoUrl: import.meta.env.DEV ? readMediaUrl(import.meta.env.VITE_BIRTHDAY_PHOTO_URL) : '',
}
