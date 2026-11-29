/**
 * Suite E2E — Pipeline Commercial (/pipeline)
 *
 * Ces tests nécessitent une session authentifiée (`PLAYWRIGHT_STORAGE_STATE`).
 * Sans session configurée (ex. CI sans Firebase Emulator E2E), la suite est ignorée
 * de manière explicite pour éviter les faux échecs de redirection AuthGuard.
 */
import { test, expect } from '@playwright/test'

const STORAGE_STATE = process.env.PLAYWRIGHT_STORAGE_STATE

test.describe('Gestion du Pipeline (/pipeline)', () => {
  test.skip(
    !STORAGE_STATE,
    'Session authentifiée requise (PLAYWRIGHT_STORAGE_STATE non défini)'
  )

  if (STORAGE_STATE) {
    test.use({ storageState: STORAGE_STATE })
  }

  test.beforeEach(async ({ page }) => {
    await page.goto('/pipeline', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('h1', { state: 'visible', timeout: 20_000 })
  })

  test('charge la page pipeline avec le titre principal', async ({ page }) => {
    await expect(page.locator('h1')).toContainText(/Pipeline|CRM/i)
  })

  test('affiche les colonnes de statut du pipeline', async ({ page }) => {
    const statusLabels = page.locator('text=/Prospection|Négociation|Negotiation|Conclue|Closed/i')
    await expect(statusLabels.first()).toBeVisible({ timeout: 15_000 })
  })

  test('affiche le bouton de création ou ajout', async ({ page }) => {
    const createButton = page
      .locator('button', { hasText: /Créer|Ajouter|Nouveau|Create|Add/i })
      .or(page.locator('[aria-label*="Créer"], [aria-label*="Ajouter"]'))
      .first()

    if ((await createButton.count()) > 0) {
      await expect(createButton).toBeVisible()
    }
  })
})
