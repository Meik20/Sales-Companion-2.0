/**
 * Suite E2E — Administration (/admin/dashboard, /admin/users)
 *
 * Ces tests nécessitent une session admin authentifiée (`PLAYWRIGHT_ADMIN_STORAGE_STATE`).
 */
import { test, expect } from '@playwright/test'

const ADMIN_STORAGE_STATE = process.env.PLAYWRIGHT_ADMIN_STORAGE_STATE

test.describe('Tableau de bord Admin (/admin)', () => {
  test.skip(
    !ADMIN_STORAGE_STATE,
    'Session admin authentifiée requise (PLAYWRIGHT_ADMIN_STORAGE_STATE non défini)'
  )

  if (ADMIN_STORAGE_STATE) {
    test.use({ storageState: ADMIN_STORAGE_STATE })
  }

  test('charge le dashboard admin et ses cartes KPI', async ({ page }) => {
    await page.goto('/admin/dashboard', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('h1')).toContainText(/Dashboard|Admin/i, { timeout: 20_000 })

    const statsCards = page.locator('[data-testid="stat-card"], .stat, [class*="card"]')
    expect(await statsCards.count()).toBeGreaterThan(0)
  })

  test('charge la page de gestion des utilisateurs', async ({ page }) => {
    await page.goto('/admin/users', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('h1')).toContainText(/Utilisateurs|Users/i, { timeout: 20_000 })

    const table = page.locator('table, [role="table"], [role="list"]').first()
    await expect(table).toBeVisible({ timeout: 15_000 })
  })
})
