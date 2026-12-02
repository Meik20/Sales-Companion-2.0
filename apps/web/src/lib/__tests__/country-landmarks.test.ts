import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  COUNTRY_LANDMARK_IMAGES,
  DEFAULT_LANDMARK_COUNTRY,
  resolveCountryLandmark
} from '../country-landmarks'

describe('country-landmarks resolution', () => {
  it('resolves official monument images for all 7 supported countries', () => {
    for (const [code, expectedPath] of Object.entries(COUNTRY_LANDMARK_IMAGES)) {
      const resolved = resolveCountryLandmark(code.toLowerCase())
      expect(resolved.countryCode).toBe(code)
      expect(resolved.imageUrl).toBe(expectedPath)

      const filePath = path.resolve(process.cwd(), 'public', expectedPath.replace(/^\//, ''))
      expect(fs.existsSync(filePath)).toBe(true)
    }
  })

  it('falls back to Cameroon monument when country is unsupported or missing', () => {
    for (const input of ['FR', 'US', '', null, undefined, 'XX']) {
      const resolved = resolveCountryLandmark(input)
      expect(resolved.countryCode).toBe(DEFAULT_LANDMARK_COUNTRY)
      expect(resolved.imageUrl).toBe('/images/landmarks/cm-reunification-monument.webp')
    }
  })
})
