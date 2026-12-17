import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { birthdayMedia } from '../../src/config/birthday-media'

describe('birthdayMedia', () => {
  it('默认使用随应用构建的全家福照片', () => {
    expect(birthdayMedia.photoUrl).toMatch(/family(?:-[^/]+)?\.jpe?g(?:\?.*)?$/i)
  })

  it('发布的照片副本存在、体积适合预缓存，且不带相机 EXIF 段', () => {
    const assetPath = resolve(process.cwd(), 'src/assets/birthday/family.jpg')
    expect(existsSync(assetPath)).toBe(true)
    const asset = readFileSync(assetPath)
    expect(asset.length).toBeGreaterThan(0)
    expect(asset.length).toBeLessThan(1_500_000)
    expect(asset.includes(Buffer.from('Exif'))).toBe(false)
  })
})
