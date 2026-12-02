import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { ANDROID_APK_URL } from '../AppInstallModal'

describe('official Android APK distribution', () => {
  it('exposes /downloads/sc-2-0.apk in public/downloads', () => {
    expect(ANDROID_APK_URL).toBe('/downloads/sc-2-0.apk')
    const apkPath = path.resolve(process.cwd(), 'public', ANDROID_APK_URL.replace(/^\//, ''))
    expect(fs.existsSync(apkPath)).toBe(true)
    const stats = fs.statSync(apkPath)
    expect(stats.size).toBeGreaterThan(100_000)
  })
})
