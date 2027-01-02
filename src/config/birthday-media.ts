/**
 * 纪念卡默认使用随应用构建的一家三口照片。
 * 源文件是视频素材/全家福.jpeg 的去元数据缩放副本；应用构建会公开提供该静态资源。
 */
import familyPhotoUrl from '../assets/birthday/family.webp'

export interface BirthdayMedia {
  photoUrl: string
}

export const birthdayMedia: BirthdayMedia = {
  photoUrl: familyPhotoUrl,
}
