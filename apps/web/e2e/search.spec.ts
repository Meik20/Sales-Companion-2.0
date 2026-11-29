/**
 * Suite E2E — Recherche d'entreprises (/search)
 *
 * Ces tests nécessitent une session authentifiée (`PLAYWRIGHT_STORAGE_STATE`).
 */
import { test, expect } from '@playwright/test'

const STORAGE_STATE = process.env.PLAYWRIGHT_STORAGE_STATE

test.describe('Recherche de prospects (/search)', () => {
  test.skip(
    !STORAGE_STATE,
    'Session authentifiée requise (PLAYWRIGHT_STORAGE_STATE non défini)'
  )

  if (STORAGE_STATE) {
    test.use({ storageState: STORAGE_STATE })
  }

  test.beforeEach(async ({ page }) => {
    await page.goto('/search', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('h1', { state: 'visible', timeout: 20_000 })
  })

  test('charge la page de recherche', async ({ page }) => {
    await expect(page.locator('h1')).toContainText(/Recherche|Search/i)
  })

  test('affiche le champ de recherche principal', async ({ page }) => {
    const searchInput = page
      .locator('input[placeholder*="Rechercher"], input[placeholder*="Search"]')
      .first()
    await expect(searchInput).toBeVisible({ timeout: 15_000 })
  })

  test('filtre les entreprises par mot-clé', async ({ page }) => {
    const searchInput = page
      .locator('input[placeholder*="Rechercher"], input[placeholder*="Search"]')
      .first()
    await searchInput.fill('Technology')
    await searchInput.press('Enter')

    const resultsContainer = page
      .locator('[data-testid="search-results"], table, [role="list"]')
      .first()
    await expect(resultsContainer).toBeVisible({ timeout: 15_000 })
  })
})
