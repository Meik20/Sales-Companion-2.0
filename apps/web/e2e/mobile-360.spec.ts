import { test, expect } from '@playwright/test'
import fs from 'node:fs'

const STORAGE_STATE = process.env.PLAYWRIGHT_STORAGE_STATE
const HAS_AUTH_STATE = Boolean(STORAGE_STATE && fs.existsSync(STORAGE_STATE))

test.describe('Mobile 360px & réseau 3G — zéro débordement horizontal', () => {
  test.use({ viewport: { width: 360, height: 800 } })

  test('les pages publiques restent utilisables à 360px sans scroll horizontal', async ({ page, context }) => {
    // Simulation 3G via CDP sur Chromium
    const cdp = await context.newCDPSession(page).catch(() => null)
    if (cdp) {
      await cdp.send('Network.enable')
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 150,
        downloadThroughput: (750 * 1024) / 8,
        uploadThroughput: (250 * 1024) / 8
      })
    }

    for (const path of ['/login', '/register', '/support']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('body')).toBeVisible()
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      expect(overflow).toBeLessThanOrEqual(2)
    }
  })

  test('le Pipeline s affiche sans débordement horizontal à 360px (authentifié)', async ({ browser }) => {
    test.skip(!HAS_AUTH_STATE, 'PLAYWRIGHT_STORAGE_STATE absent')
    const context = await browser.newContext({
      viewport: { width: 360, height: 800 },
      storageState: STORAGE_STATE
    })
    const page = await context.newPage()
    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('body')).toBeVisible()
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth
    })
    expect(overflow).toBeLessThanOrEqual(2)
    await context.close()
  })
})
